var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

exports.main = async (event, context) => {
  var { action, data } = event;
  // 兼容性修复：mine/index.js resetCloudData 传的是 type:"resetData"
  // 而本云函数 dispatch 用的是 action，这里统一兼容
  if (!action && event.type) action = event.type;

  switch (action) {
    case 'getProgress':
      return await getProgress(event);
    case 'updateProgress':
      return await updateProgress(event);
    case 'completeSubStage':
      return await completeSubStage(event);
    case 'syncAllData':
      return await syncAllData(event);
    case 'getAllData':
      return await getAllData(event);
    case 'resetData':
      return await resetData(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 重置当前用户的进度数据（stage_progress 集合）
async function resetData(event) {
  var { openid } = event;
  if (!openid) return { code: 400, message: '缺少 openid' };
  try {
    var res = await db.collection('stage_progress').where({ openid: openid }).get();
    for (var i = 0; i < res.data.length; i++) {
      await db.collection('stage_progress').doc(res.data[i]._id).remove();
    }
    return { code: 200, message: '重置成功' };
  } catch (e) {
    if (e.errCode === -502005) return { code: 200, message: '无数据' };
    return { code: 500, message: e.message };
  }
}

async function getProgress(event) {
  var { openid } = event;
  try {
    var res = await db.collection('stage_progress').where({ openid: openid }).get();
    return { code: 200, data: res.data[0] || null };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function updateProgress(event) {
  var { openid, currentStageIndex, currentSubIndex, decorationType } = event.data;
  try {
    var existing = await db.collection('stage_progress').where({ openid: openid }).get();
    var updateData = {
      currentStageIndex: currentStageIndex,
      currentSubIndex: currentSubIndex,
      decorationType: decorationType,
      updatedAt: db.serverDate()
    };
    if (existing.data.length > 0) {
      await db.collection('stage_progress').doc(existing.data[0]._id).update({ data: updateData });
    } else {
      updateData.openid = openid;
      updateData.createdAt = db.serverDate();
      await db.collection('stage_progress').add({ data: updateData });
    }
    return { code: 200, message: '进度已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

async function completeSubStage(event) {
  var { openid, stageId, subId } = event.data;
  try {
    var existing = await db.collection('stage_progress').where({ openid: openid }).get();
    if (existing.data.length === 0) return { code: 404, message: '未找到进度记录' };
    var progress = existing.data[0];
    var completedSubs = progress.completedSubs || [];
    if (completedSubs.indexOf(subId) === -1) {
      completedSubs.push(subId);
    }
    await db.collection('stage_progress').doc(progress._id).update({
      data: { completedSubs: completedSubs, updatedAt: db.serverDate() }
    });
    return { code: 200, message: '子阶段已完成' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 同步所有进度相关数据（一次性写入）
async function syncAllData(event) {
  var { openid, data } = event;
  try {
    var existing = await db.collection('stage_progress').where({ openid: openid }).get();
    var updateData = Object.assign({}, data, { updatedAt: db.serverDate() });
    if (existing.data.length > 0) {
      await db.collection('stage_progress').doc(existing.data[0]._id).update({ data: updateData });
    } else {
      updateData.openid = openid;
      updateData.createdAt = db.serverDate();
      await db.collection('stage_progress').add({ data: updateData });
    }
    return { code: 200, message: '同步成功' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 获取所有进度相关数据（启动时拉取）
async function getAllData(event) {
  var { openid } = event;
  try {
    var res = await db.collection('stage_progress').where({ openid: openid }).get();
    if (res.data.length > 0) {
      return { code: 200, data: res.data[0] };
    }
    return { code: 200, data: null };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
