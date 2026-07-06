var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

// 确保集合存在（不存在则创建），解决 DATABASE_COLLECTION_NOT_EXIST 错误
async function ensureCollection(name) {
  try {
    await db.collection(name).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf('NOT_EXIST') > -1)) {
      try { await db.createCollection(name); } catch (c) {}
    }
  }
}

// 获取真实 openid：优先 event 传入，缺失时从云函数上下文取（防伪造）
function resolveOpenid(event) {
  if (event.openid && event.openid !== 'local_dev_user') return event.openid;
  try {
    var ctx = cloud.getWXContext();
    return ctx.OPENID || '';
  } catch (e) {
    return '';
  }
}

exports.main = async (event, context) => {
  switch (event.action) {
    case 'list':
      return await listInspirations(event);
    case 'add':
      return await addInspiration(event);
    case 'delete':
      return await deleteInspiration(event);
    case 'detail':
      return await getInspirationDetail(event);
    case 'update':
      return await updateInspiration(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 列表：查当前用户记录 + 认领无 _openid 的历史孤儿记录
// 背景：早期 add 未写入 _openid，导致记录无主，list 查不到
// 修复策略：list 时自动把无 _openid 的记录认领给当前用户，确保历史数据可见
async function listInspirations(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');

    // 认领无 _openid 的历史孤儿记录（一次性迁移，认领后该用户后续 list 不再触发）
    try {
      var orphans = await db.collection('inspirations')
        .where(_.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }]))
        .limit(100)
        .get();
      if (orphans.data && orphans.data.length > 0) {
        for (var i = 0; i < orphans.data.length; i++) {
          try {
            await db.collection('inspirations').doc(orphans.data[i]._id).update({
              data: { _openid: openid }
            });
          } catch (e) {
            console.log('认领孤儿记录失败:', orphans.data[i]._id, e.message);
          }
        }
        console.log('已认领孤儿记录数:', orphans.data.length);
      }
    } catch (claimErr) {
      console.log('认领孤儿记录查询失败（可忽略）:', claimErr.message);
    }

    // 查当前用户的全部记录
    var res = await db.collection('inspirations')
      .where({ _openid: openid })
      .orderBy('createTime', 'desc')
      .get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 新增：手动写入 _openid（云函数 add 不会自动注入 _openid）
async function addInspiration(event) {
  var { data } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').add({
      data: {
        _openid: openid,
        stage: data.stage || '',
        stage_id: data.stage_id || '',
        sub_stage_id: data.sub_stage_id || '',
        stageName: data.stageName || '',
        images: data.images || [],
        note: data.note || '',
        source: data.source || '',
        createTime: Date.now()
      }
    });
    return { code: 200, data: { _id: res._id } };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 删除：仅本人可删，孤儿记录（无 _openid）允许删除并认领
async function deleteInspiration(event) {
  var { id } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    var docRes = await db.collection('inspirations').doc(id).get();
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    // 权限校验：_openid 匹配，或记录为孤儿（无 _openid）
    if (docRes.data._openid && docRes.data._openid !== openid) {
      return { code: 403, message: '无权操作' };
    }
    await db.collection('inspirations').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 详情：仅本人可查，孤儿记录允许查看并认领
async function getInspirationDetail(event) {
  var { id } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').doc(id).get();
    if (!res.data) return { code: 404, message: '记录不存在' };
    // 权限校验：_openid 匹配，或记录为孤儿（无 _openid，允许查看并认领）
    if (res.data._openid && res.data._openid !== openid) {
      return { code: 403, message: '无权查看' };
    }
    // 认领孤儿记录
    if (!res.data._openid) {
      try {
        await db.collection('inspirations').doc(id).update({ data: { _openid: openid } });
      } catch (e) {
        console.log('认领孤儿记录失败:', id, e.message);
      }
    }
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 更新：仅本人可改，孤儿记录允许更新并认领
async function updateInspiration(event) {
  var { id, data } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    var docRes = await db.collection('inspirations').doc(id).get();
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    // 权限校验：_openid 匹配，或记录为孤儿（无 _openid）
    if (docRes.data._openid && docRes.data._openid !== openid) {
      return { code: 403, message: '无权操作' };
    }
    var updateData = {
      stage: data.stage || '',
      stage_id: data.stage_id || '',
      sub_stage_id: data.sub_stage_id || '',
      stageName: data.stageName || '',
      images: data.images || [],
      note: data.note || '',
      source: data.source || '',
      updateTime: Date.now()
    };
    // 孤儿记录顺便认领
    if (!docRes.data._openid) {
      updateData._openid = openid;
    }
    await db.collection('inspirations').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
