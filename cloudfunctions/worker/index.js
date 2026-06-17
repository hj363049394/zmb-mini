var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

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

async function listWorkers(event) {
  var { openid } = event;
  try {
    var res = await db.collection('workers').where({ _openid: openid }).orderBy('createTime', 'desc').get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function addWorker(event) {
  var { data } = event;
  try {
    var res = await db.collection('workers').add({
      data: {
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

async function updateWorker(event) {
  var { id, data } = event;
  try {
    var updateData = Object.assign({}, data, { updateTime: Date.now() });
    await db.collection('workers').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function deleteWorker(event) {
  var { id } = event;
  try {
    await db.collection('workers').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
