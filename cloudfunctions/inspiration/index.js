var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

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

async function listInspirations(event) {
  var { openid } = event;
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').where({ _openid: openid }).orderBy('createTime', 'desc').get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function addInspiration(event) {
  var { data } = event;
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').add({
      data: {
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

async function deleteInspiration(event) {
  var { id } = event;
  try {
    await ensureCollection('inspirations');
    await db.collection('inspirations').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 详情：仅本人可查（_openid 校验）
async function getInspirationDetail(event) {
  var { id, openid } = event;
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').doc(id).get();
    if (!res.data || res.data._openid !== openid) {
      return { code: 403, message: '无权查看' };
    }
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 更新：仅本人可改（_openid 校验），保留原 createTime，新增 updateTime
async function updateInspiration(event) {
  var { id, openid, data } = event;
  try {
    await ensureCollection('inspirations');
    // 权限校验：通过 doc 查询确保 _openid 匹配
    var docRes = await db.collection('inspirations').doc(id).get();
    if (!docRes.data || docRes.data._openid !== openid) {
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
    await db.collection('inspirations').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
