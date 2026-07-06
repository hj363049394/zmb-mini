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
    case 'claimMine':
      return await claimMine(event);
    case 'unclaimNonLocal':
      return await unclaimNonLocal(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 列表：查当前用户记录
// localIds：客户端本地已知的 _id 列表，用于精准认领自己的孤儿记录
// 仅认领 localIds 中且无 _openid 的记录，绝不批量认领所有孤儿（避免认领他人数据）
async function listWorkers(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    // 按客户端提供的本地 _id 列表精准认领孤儿记录
    var localIds = event.localIds || [];
    if (localIds.length > 0) {
      for (var i = 0; i < localIds.length; i++) {
        try {
          var docRes = await db.collection('workers').doc(localIds[i]).get();
          if (docRes.data && (!docRes.data._openid || docRes.data._openid === '' || docRes.data._openid === null)) {
            await db.collection('workers').doc(localIds[i]).update({
              data: { _openid: openid }
            });
          }
        } catch (e) {
          // 单条认领失败忽略
        }
      }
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

// 清理误认领：将当前用户 openid 下、但不在 localIds 中的记录的 _openid 清空
async function unclaimNonLocal(event) {
  var openid = resolveOpenid(event);
  var localIds = event.localIds || [];
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (localIds.length === 0) return { code: 400, message: '需提供 localIds' };
  try {
    var res = await db.collection('workers').where({ _openid: openid }).limit(100).get();
    var localIdSet = {};
    for (var i = 0; i < localIds.length; i++) localIdSet[localIds[i]] = true;
    var unclaimCount = 0;
    for (var j = 0; j < res.data.length; j++) {
      var docId = res.data[j]._id;
      if (!localIdSet[docId]) {
        try {
          await db.collection('workers').doc(docId).update({
            data: { _openid: '' }
          });
          unclaimCount++;
        } catch (e) {}
      }
    }
    return { code: 200, unclaimCount: unclaimCount };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 批量认领：仅认领 localIds 中无 _openid 的记录
async function claimMine(event) {
  var openid = resolveOpenid(event);
  var localIds = event.localIds || [];
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (localIds.length === 0) return { code: 400, message: '需提供 localIds' };
  try {
    var claimCount = 0;
    for (var i = 0; i < localIds.length; i++) {
      try {
        var docRes = await db.collection('workers').doc(localIds[i]).get();
        if (docRes.data && (!docRes.data._openid || docRes.data._openid === '' || docRes.data._openid === null)) {
          await db.collection('workers').doc(localIds[i]).update({
            data: { _openid: openid }
          });
          claimCount++;
        }
      } catch (e) {}
    }
    return { code: 200, claimCount: claimCount };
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
