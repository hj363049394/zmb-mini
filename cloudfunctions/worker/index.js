var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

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
      return await listWorkers(event);
    case 'add':
      return await addWorker(event);
    case 'update':
      return await updateWorker(event);
    case 'delete':
      return await deleteWorker(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 列表：查当前用户记录 + 认领无 _openid 的历史孤儿记录
// 背景：早期 add 未写入 _openid，导致记录无主，list 查不到
async function listWorkers(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    // 认领无 _openid 的历史孤儿记录
    try {
      var orphans = await db.collection('workers')
        .where(_.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }]))
        .limit(100)
        .get();
      if (orphans.data && orphans.data.length > 0) {
        for (var i = 0; i < orphans.data.length; i++) {
          try {
            await db.collection('workers').doc(orphans.data[i]._id).update({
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

    var res = await db.collection('workers')
      .where({ _openid: openid })
      .orderBy('createTime', 'desc')
      .get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 新增：手动写入 _openid（云函数 add 不会自动注入 _openid）
async function addWorker(event) {
  var { data } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    var res = await db.collection('workers').add({
      data: {
        _openid: openid,
        type: data.type || 'worker',
        name: data.name,
        trade: data.trade,
        phone: data.phone,
        source: data.source || '',
        price: data.price || '',
        note: data.note || '',
        images: data.images || [],
        rating: data.rating || 0,
        status: data.status || 'candidate',
        stages: data.stages || [],
        createTime: Date.now()
      }
    });
    return { code: 200, data: { _id: res._id } };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 更新：仅本人可改，孤儿记录允许更新并认领
async function updateWorker(event) {
  var { id, data } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    var docRes = await db.collection('workers').doc(id).get();
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    // 权限校验：_openid 匹配，或记录为孤儿（无 _openid）
    if (docRes.data._openid && docRes.data._openid !== openid) {
      return { code: 403, message: '无权操作' };
    }
    var updateData = Object.assign({}, data, { updateTime: Date.now() });
    // 孤儿记录顺便认领
    if (!docRes.data._openid) {
      updateData._openid = openid;
    }
    await db.collection('workers').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 删除：仅本人可删，孤儿记录允许删除
async function deleteWorker(event) {
  var { id } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    var docRes = await db.collection('workers').doc(id).get();
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    // 权限校验：_openid 匹配，或记录为孤儿（无 _openid）
    if (docRes.data._openid && docRes.data._openid !== openid) {
      return { code: 403, message: '无权操作' };
    }
    await db.collection('workers').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
