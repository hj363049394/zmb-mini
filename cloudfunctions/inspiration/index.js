var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

exports.main = async (event, context) => {
  switch (event.action) {
    case 'list':
      return await listInspirations(event);
    case 'add':
      return await addInspiration(event);
    case 'delete':
      return await deleteInspiration(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

async function listInspirations(event) {
  var { openid } = event;
  try {
    var res = await db.collection('inspirations').where({ _openid: openid }).orderBy('createTime', 'desc').get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function addInspiration(event) {
  var { data } = event;
  try {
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
    await db.collection('inspirations').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
