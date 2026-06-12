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
  var { openid, status } = event;
  try {
    var query = { openid: openid };
    if (status) query.status = status;
    var res = await db.collection('workers').where(query).orderBy('createdAt', 'desc').get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function addWorker(event) {
  var { openid, name, trade, phone, source, quotePrice, note, portfolio, relatedStages } = event.data;
  try {
    var res = await db.collection('workers').add({
      data: {
        openid: openid,
        name: name,
        trade: trade,
        phone: phone,
        source: source || '',
        quotePrice: quotePrice || 0,
        note: note || '',
        portfolio: portfolio || [],
        relatedStages: relatedStages || [],
        status: 'candidate',
        rating: 0,
        ratedAt: null,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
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
    var updateData = Object.assign({}, data, { updatedAt: db.serverDate() });
    await db.collection('workers').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function deleteWorker(event) {
  var { id } = event.data;
  try {
    await db.collection('workers').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
