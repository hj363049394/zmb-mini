const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 全量数据同步云函数
 * 支持 pullAll（拉取所有数据）和 pushAll（推送所有数据）
 * 数据存储在 user_data 集合中，每个用户一个文档
 *
 * 修复历史：云函数 admin 身份 add 不自动注入 _openid，旧数据可能缺失该字段
 * pullAll 增加孤儿记录认领逻辑：按 _openid 查不到时，认领无 _openid 的记录
 */

// 确保集合存在（支持自定义集合名，默认 user_data）
async function ensureCollection(collectionName) {
  var name = collectionName || "user_data";
  try {
    await db.collection(name).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try {
        await db.createCollection(name);
      } catch (err) {
        console.error("创建集合 " + name + " 失败:", err);
      }
    }
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.action) {
    case "pullAll":
      return await pullAll(openid, event);
    case "pushAll":
      return await pushAll(openid, event.data);
    case "hasData":
      return await hasData(openid);
    case "resetUserData":
      return await resetUserData(openid, event.modules);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

// 重置 user_data 文档中的指定模块字段
// modules: ['progress'] / ['checklist'] / ['bookkeeping'] / ['all']
// 注意：checklist/bookkeeping 模块已拆分到独立集合，这里仅清 user_data 残留字段
//       独立集合的清理由对应云函数的 resetData 负责（checklist.resetData / bookkeeping.resetData）
async function resetUserData(openid, modules) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!modules || !modules.length) return { code: -1, msg: "无 modules" };

  try {
    var existing = await db.collection("user_data").where({ _openid: openid }).get();
    if (existing.data.length === 0) {
      return { code: 0, msg: "无数据可重置" };
    }
    var doc = existing.data[0];
    var updateData = { updated_at: db.serverDate() };

    for (var i = 0; i < modules.length; i++) {
      var mod = modules[i];
      if (mod === 'progress') {
        // 清进度相关字段
        if (doc.globalData) {
          updateData['globalData.currentStageIndex'] = 0;
          updateData['globalData.currentSubIndex'] = 0;
          // progress_start_date 不清，保留开工日期记忆
        }
        // 清各 type 的进度字段
        var types = ['rough', 'second', 'partial', 'luxury'];
        for (var t = 0; t < types.length; t++) {
          updateData['typeData.' + types[t] + '.subStageStatus'] = {};
          updateData['typeData.' + types[t] + '.completedSubs'] = [];
          updateData['typeData.' + types[t] + '.customSubs'] = [];
        }
      } else if (mod === 'checklist') {
        // checklist 已拆分到独立集合，这里仅清 user_data 残留的历史字段
        var types2 = ['rough', 'second', 'partial', 'luxury'];
        for (var t2 = 0; t2 < types2.length; t2++) {
          updateData['typeData.' + types2[t2] + '.checkResults'] = {};
          updateData['typeData.' + types2[t2] + '.checklistResults'] = {};
          updateData['typeData.' + types2[t2] + '.checklistCustom'] = {};
          updateData['typeData.' + types2[t2] + '.latestReport'] = null;
        }
      } else if (mod === 'bookkeeping') {
        // bookkeeping 已拆分到独立集合，这里仅清 user_data 残留的历史字段 + budgetData
        var types3 = ['rough', 'second', 'partial', 'luxury'];
        for (var t3 = 0; t3 < types3.length; t3++) {
          updateData['typeData.' + types3[t3] + '.bookkeepingRecords'] = [];
          updateData['typeData.' + types3[t3] + '.bookkeepingSummary'] = {};
          updateData['typeData.' + types3[t3] + '.budgetData'] = null;
        }
      } else if (mod === 'all') {
        // 整个文档清空（保留 _openid）
        updateData = {
          globalData: {},
          typeData: {},
          globalBusinessData: {},
          updated_at: db.serverDate()
        };
        break;
      }
    }

    await db.collection("user_data").doc(doc._id).update({ data: updateData });
    console.log('[resetUserData] 已重置模块:', modules, 'for openid:', openid);
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    return { code: -1, msg: "重置失败", err: e.message };
  }
}

// 检查云端是否有用户数据
async function hasData(openid) {
  try {
    var res = await db.collection("user_data").where({ _openid: openid }).get();
    var doc = res.data[0];
    if (doc && doc.globalData && doc.globalData.decoration_type) {
      return { code: 0, hasData: true };
    }
    return { code: 0, hasData: false };
  } catch (e) {
    return { code: -1, msg: "查询失败", err: e.message };
  }
}

// 拉取所有数据
// 1. 先按 _openid 精准查
// 2. 查不到时，仅当客户端传入 localDocId（本地缓存的历史文档 id）才认领该特定文档
//    避免盲认领他人数据（参照 worker/index.js 的 localIds 安全模式）
// 3. 文档过大时（超 800KB 字节）裁剪大数组字段，避免云函数响应超 1MB 限制
//    关键：用 Buffer.byteLength 计算字节数（中文字符占 3 字节，string.length 会低估）
async function pullAll(openid, event) {
  try {
    // 1. 按 _openid 精准查（按 updated_at 降序，取最新的一条）
    var res = await db.collection("user_data")
      .where({ _openid: openid })
      .orderBy('updated_at', 'desc')
      .limit(1)
      .get();
    if (res.data.length > 0) {
      var doc = res.data[0];
      // 剥离已拆分到独立集合的字段（避免 user_data 文档过大超 1MB）
      // - inspirations → inspiration 云函数
      // - workers → worker 云函数
      // - bookkeepingRecords/bookkeepingSummary → bookkeeping 云函数
      // - checkResults/checklistResults/checklistCustom/latestReport → checklist 云函数
      if (doc.typeData) {
        var types = Object.keys(doc.typeData);
        var fieldsToStrip = ['inspirations', 'workers', 'bookkeepingRecords', 'bookkeepingSummary',
                             'checkResults', 'checklistResults', 'checklistCustom', 'latestReport'];
        for (var i = 0; i < types.length; i++) {
          var td = doc.typeData[types[i]];
          if (!td) continue;
          for (var f = 0; f < fieldsToStrip.length; f++) {
            if (td[fieldsToStrip[f]] !== undefined) {
              delete td[fieldsToStrip[f]];
            }
          }
        }
      }
      // trimLargeArrays 兜底：极端情况下仍可能超限
      // 注意：inspirations/workers/bookkeepingRecords 已在 fieldsToStrip 剥离，
      //       trimLargeArrays 现在主要裁剪 completedSubs/customSubs 等剩余数组
      var docStr = JSON.stringify(doc);
      var docBytes = Buffer.byteLength(docStr, 'utf8');
      console.log('[pullAll] 文档大小: ' + Math.round(docBytes / 1024) + 'KB, openid:', openid);

      // 字段级诊断日志（文档超 500KB 时输出每个字段大小，便于定位体积来源）
      if (docBytes > 500 * 1024 && doc.typeData) {
        var dTypes = Object.keys(doc.typeData);
        for (var dti = 0; dti < dTypes.length; dti++) {
          var dtd = doc.typeData[dTypes[dti]];
          if (!dtd) continue;
          var dFields = Object.keys(dtd);
          for (var dfi = 0; dfi < dFields.length; dfi++) {
            try {
              var fBytes = Buffer.byteLength(JSON.stringify(dtd[dFields[dfi]]), 'utf8');
              if (fBytes > 10 * 1024) {
                console.log('[pullAll] typeData.' + dTypes[dti] + '.' + dFields[dfi] + ': ' + Math.round(fBytes / 1024) + 'KB');
              }
            } catch (fe) {}
          }
        }
      }

      if (docBytes > 800 * 1024) {
        console.log('[pullAll] 文档过大 ' + Math.round(docBytes / 1024) + 'KB，裁剪大数组字段');
        doc = trimLargeArrays(doc);
        var afterStr = JSON.stringify(doc);
        var afterBytes = Buffer.byteLength(afterStr, 'utf8');
        if (afterBytes > 800 * 1024) {
          console.log('[pullAll] 裁剪后仍 ' + Math.round(afterBytes / 1024) + 'KB，二次激进裁剪');
          doc = trimLargeArraysAggressive(doc);
          var finalStr = JSON.stringify(doc);
          var finalBytes = Buffer.byteLength(finalStr, 'utf8');
          if (finalBytes > 900 * 1024) {
            // 三次裁剪后仍超限：自动清理 user_data 文档（瘦身），然后返回最小数据集
            console.log('[pullAll] 三次裁剪后仍 ' + Math.round(finalBytes / 1024) + 'KB，自动清理 user_data');
            try {
              await cleanLargeUserData(doc._id, doc.typeData);
            } catch (cleanErr) {
              console.log('[pullAll] cleanLargeUserData 失败:', cleanErr.message);
            }
            // 返回最小数据集（仅 globalData + globalBusinessData，typeData 清空）
            var minimalDoc = {
              _id: doc._id,
              _openid: doc._openid,
              globalData: doc.globalData || {},
              typeData: {},
              globalBusinessData: doc.globalBusinessData || {}
            };
            console.log('[pullAll] 返回最小数据集，typeData 已清空');
            return { code: 0, data: minimalDoc, msg: '文档过大，已清理并返回最小数据' };
          }
        }
      }
      return { code: 0, data: doc };
    }

    // 2. 查不到：仅当客户端传入 localDocId 时，认领该特定文档
    //    不再盲认领任意孤儿记录，避免跨用户数据污染
    var localDocId = event && event.localDocId;
    if (localDocId) {
      try {
        var docRes = await db.collection("user_data").doc(localDocId).get();
        if (docRes && docRes.data) {
          var doc = docRes.data;
          // 仅当该文档确实无 _openid 时才认领
          var isEmptyOpenid = !doc._openid || doc._openid === '' || doc._openid === null;
          if (isEmptyOpenid) {
            // 条件更新（CAS）：仅当 _openid 仍为空时才写入，避免并发竞态
            var updateRes = await db.collection("user_data").where({
              _id: localDocId,
              _openid: _.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }])
            }).update({ data: { _openid: openid } });

            if (updateRes.stats && updateRes.stats.updated > 0) {
              console.log('[pullAll] 认领本地已知孤儿记录:', localDocId, '→ openid:', openid);
              var claimedRes = await db.collection("user_data").doc(localDocId).get();
              return { code: 0, data: claimedRes.data };
            } else {
              // 已被他人认领，不能使用
              console.log('[pullAll] 文档已被他人认领:', localDocId);
            }
          } else if (doc._openid === openid) {
            // 已经是自己的，直接返回
            return { code: 0, data: doc };
          }
        }
      } catch (docErr) {
        console.log('[pullAll] 查询 localDocId 失败:', docErr.message);
      }
    }

    // 3. 返回 orphanCount 让客户端知道有多少孤儿记录（用于"找回历史数据"入口）
    //    但不自动认领，由用户手动触发认领流程
    return { code: 0, data: null };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection();
      return { code: 0, data: null };
    }
    return { code: -1, msg: "拉取失败", err: e.message };
  }
}

// 自动清理 user_data 文档：删除所有大字段，瘦身到合理大小
// 在 pullAll 三次裁剪后仍超限时调用
// 清理策略：
//   1. 删除已知的大字段（8 个 fieldsToStrip + budgetData）
//   2. 裁剪 completedSubs/customSubs 到 20 条
//   3. 用字段路径更新（_.remove），避免整体覆盖
async function cleanLargeUserData(docId, typeData) {
  if (!docId || !typeData) return;
  var updateData = {};
  var types = Object.keys(typeData);
  var fieldsToRemove = ['inspirations', 'workers', 'bookkeepingRecords', 'bookkeepingSummary',
                        'checkResults', 'checklistResults', 'checklistCustom', 'latestReport',
                        'budgetData'];
  for (var i = 0; i < types.length; i++) {
    var type = types[i];
    var td = typeData[type];
    if (!td) continue;

    // 删除大字段
    for (var f = 0; f < fieldsToRemove.length; f++) {
      if (td[fieldsToRemove[f]] !== undefined) {
        updateData['typeData.' + type + '.' + fieldsToRemove[f]] = _.remove();
      }
    }

    // 裁剪 completedSubs/customSubs 到 20 条
    if (td.completedSubs && Array.isArray(td.completedSubs) && td.completedSubs.length > 20) {
      updateData['typeData.' + type + '.completedSubs'] = td.completedSubs.slice(0, 20);
    }
    if (td.customSubs && Array.isArray(td.customSubs) && td.customSubs.length > 20) {
      updateData['typeData.' + type + '.customSubs'] = td.customSubs.slice(0, 20);
    }
  }

  if (Object.keys(updateData).length === 0) {
    console.log('[cleanLargeUserData] 无字段可清理');
    return;
  }

  try {
    var res = await db.collection("user_data").doc(docId).update({ data: updateData });
    console.log('[cleanLargeUserData] 清理完成, docId:', docId,
      '清理字段数:', Object.keys(updateData).length,
      'updated:', res.stats ? res.stats.updated : 'unknown');
  } catch (e) {
    console.log('[cleanLargeUserData] 清理失败:', e.message);
    throw e;
  }
}

// 裁剪大数组字段：文档过大时，保留每个数组的最新 30 条，避免云函数响应超 1MB
// 注意：inspirations/workers/bookkeepingRecords 已在 fieldsToStrip 剥离，
//       这里主要裁剪 completedSubs/customSubs 等剩余数组（极端情况下可能超限）
function trimLargeArrays(doc) {
  if (!doc || !doc.typeData) return doc;
  var types = Object.keys(doc.typeData);
  var MAX = 30;
  for (var i = 0; i < types.length; i++) {
    var td = doc.typeData[types[i]];
    if (!td) continue;
    // 裁剪剩余数组字段（inspirations/workers/bookkeepingRecords 已剥离，这里兜底）
    if (td.inspirations && Array.isArray(td.inspirations) && td.inspirations.length > MAX) {
      td.inspirations = td.inspirations.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX);
    }
    if (td.workers && Array.isArray(td.workers) && td.workers.length > MAX) {
      td.workers = td.workers.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX);
    }
    if (td.bookkeepingRecords && Array.isArray(td.bookkeepingRecords) && td.bookkeepingRecords.length > MAX) {
      td.bookkeepingRecords = td.bookkeepingRecords.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX);
    }
    // 裁剪 completedSubs/customSubs（极端情况下可能很多）
    if (td.completedSubs && Array.isArray(td.completedSubs) && td.completedSubs.length > MAX) {
      td.completedSubs = td.completedSubs.slice(0, MAX);
    }
    if (td.customSubs && Array.isArray(td.customSubs) && td.customSubs.length > MAX) {
      td.customSubs = td.customSubs.slice(0, MAX);
    }
    // 裁剪 budgetData（可能含图片 fileID）
    if (td.budgetData && typeof td.budgetData === 'object') {
      delete td.budgetData;
    }
  }
  return doc;
}

// 二次激进裁剪：保留每个数组的最新 10 条，并移除 images 字段（体积大且可从云存储恢复）
function trimLargeArraysAggressive(doc) {
  if (!doc || !doc.typeData) return doc;
  var types = Object.keys(doc.typeData);
  var MAX = 10;
  for (var i = 0; i < types.length; i++) {
    var td = doc.typeData[types[i]];
    if (!td) continue;
    if (td.inspirations && Array.isArray(td.inspirations)) {
      td.inspirations = td.inspirations.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX).map(function (item) {
        var trimmed = {};
        for (var k in item) {
          if (k !== 'images' && k !== 'imageList') trimmed[k] = item[k];
        }
        return trimmed;
      });
    }
    if (td.workers && Array.isArray(td.workers)) {
      td.workers = td.workers.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX).map(function (item) {
        var trimmed = {};
        for (var k in item) {
          if (k !== 'images' && k !== 'imageList') trimmed[k] = item[k];
        }
        return trimmed;
      });
    }
    if (td.bookkeepingRecords && Array.isArray(td.bookkeepingRecords) && td.bookkeepingRecords.length > MAX) {
      td.bookkeepingRecords = td.bookkeepingRecords.slice().sort(function (a, b) {
        var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
      }).slice(0, MAX);
    }
    // 激进裁剪：completedSubs/customSubs 也裁剪到 10 条
    if (td.completedSubs && Array.isArray(td.completedSubs) && td.completedSubs.length > MAX) {
      td.completedSubs = td.completedSubs.slice(0, MAX);
    }
    if (td.customSubs && Array.isArray(td.customSubs) && td.customSubs.length > MAX) {
      td.customSubs = td.customSubs.slice(0, MAX);
    }
    // budgetData 直接删除（可从预算页面恢复）
    if (td.budgetData) delete td.budgetData;
  }
  return doc;
}

function deepMerge(target, source) {
  if (!source) return target || {};
  if (!target) return source;
  var result = {};
  for (var key in target) {
    result[key] = target[key];
  }
  for (var key in source) {
    if (Array.isArray(source[key])) {
      // 数组按 _id/id 去重合并：source 优先级高（覆盖同 id 的 target 项）
      result[key] = mergeArrayById(target[key] || [], source[key]);
    } else if (typeof source[key] === 'object' && source[key] !== null) {
      result[key] = deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

// 数组按 _id/id 去重合并：合并 target 和 source，同 id 项以 source 为准
// 用于 workers / inspirations / bookkeepingRecords 等数组字段，避免按索引合并错乱
function mergeArrayById(targetArr, sourceArr) {
  if (!targetArr || !targetArr.length) return sourceArr || [];
  if (!sourceArr || !sourceArr.length) return targetArr;
  var merged = [];
  var idMap = {};  // id → 在 merged 中的索引

  // 先放 target
  for (var i = 0; i < targetArr.length; i++) {
    var id = targetArr[i]._id || targetArr[i].id || ('__idx_' + i);
    merged.push(targetArr[i]);
    idMap[id] = merged.length - 1;
  }
  // 再用 source 覆盖/追加
  for (var j = 0; j < sourceArr.length; j++) {
    var sid = sourceArr[j]._id || sourceArr[j].id;
    if (sid && idMap[sid] !== undefined) {
      // 同 id 项：source 覆盖 target（深合并）
      merged[idMap[sid]] = deepMerge(merged[idMap[sid]], sourceArr[j]);
    } else {
      // 新项追加
      merged.push(sourceArr[j]);
      if (sid) idMap[sid] = merged.length - 1;
    }
  }
  return merged;
}

async function pushAll(openid, data) {
  if (!data) return { code: -1, msg: "无数据" };

  try {
    var existing = await db.collection("user_data").where({ _openid: openid }).get();

    var incomingGlobal = data.globalData || {};
    var incomingTypeData = data.typeData || {};
    var incomingBusiness = data.globalBusinessData || {};

    // 剥离已拆分到独立集合的字段（避免存回 user_data 导致文档膨胀）
    // - inspirations → inspiration 云函数
    // - workers → worker 云函数
    // - bookkeepingRecords/bookkeepingSummary → bookkeeping 云函数
    // - checkResults/checklistResults/checklistCustom/latestReport → checklist 云函数
    var iTypes = Object.keys(incomingTypeData);
    var fieldsToStripPush = ['inspirations', 'workers', 'bookkeepingRecords', 'bookkeepingSummary',
                             'checkResults', 'checklistResults', 'checklistCustom', 'latestReport'];
    for (var ii = 0; ii < iTypes.length; ii++) {
      var itd = incomingTypeData[iTypes[ii]];
      if (!itd) continue;
      for (var ff = 0; ff < fieldsToStripPush.length; ff++) {
        if (itd[fieldsToStripPush[ff]] !== undefined) {
          delete itd[fieldsToStripPush[ff]];
        }
      }
    }

    var doc;
    if (existing.data.length > 0) {
      var existingDoc = existing.data[0];

      // 对 existingDoc 也做字段剥离（清理历史数据，避免 deepMerge 合并后膨胀）
      // 这很重要：如果 existingDoc 含大量历史 inspirations/workers，deepMerge 合并后会超 1MB
      if (existingDoc.typeData) {
        var eTypes = Object.keys(existingDoc.typeData);
        for (var et = 0; et < eTypes.length; et++) {
          var etd = existingDoc.typeData[eTypes[et]];
          if (!etd) continue;
          for (var ef = 0; ef < fieldsToStripPush.length; ef++) {
            if (etd[fieldsToStripPush[ef]] !== undefined) {
              delete etd[fieldsToStripPush[ef]];
            }
          }
        }
      }

      var mergedGlobal = deepMerge(existingDoc.globalData || {}, incomingGlobal);
      var mergedTypeData = deepMerge(existingDoc.typeData || {}, incomingTypeData);
      var mergedBusiness = deepMerge(existingDoc.globalBusinessData || {}, incomingBusiness);

      doc = {
        globalData: mergedGlobal,
        typeData: mergedTypeData,
        globalBusinessData: mergedBusiness,
        updated_at: db.serverDate()
      };

      // update 前检查文档大小，避免 413 Payload Too Large
      var pushStr = JSON.stringify(doc);
      var pushBytes = Buffer.byteLength(pushStr, 'utf8');
      console.log('[pushAll] 文档大小: ' + Math.round(pushBytes / 1024) + 'KB, openid:', openid);
      if (pushBytes > 800 * 1024) {
        // 文档过大：用 trimLargeArrays 裁剪
        console.log('[pushAll] 文档过大 ' + Math.round(pushBytes / 1024) + 'KB，裁剪后更新');
        doc.typeData = (function(d) {
          var t = Object.keys(d.typeData || {});
          for (var ti = 0; ti < t.length; ti++) {
            var td = d.typeData[t[ti]];
            if (!td) continue;
            if (td.completedSubs && Array.isArray(td.completedSubs) && td.completedSubs.length > 30) td.completedSubs = td.completedSubs.slice(0, 30);
            if (td.customSubs && Array.isArray(td.customSubs) && td.customSubs.length > 30) td.customSubs = td.customSubs.slice(0, 30);
            if (td.budgetData) delete td.budgetData;
          }
          return d.typeData;
        })(doc);
        var afterPushStr = JSON.stringify(doc);
        var afterPushBytes = Buffer.byteLength(afterPushStr, 'utf8');
        if (afterPushBytes > 900 * 1024) {
          // 裁剪后仍超限：自动清理 user_data 大字段（瘦身），然后仅更新标量
          console.log('[pushAll] 裁剪后仍 ' + Math.round(afterPushBytes / 1024) + 'KB，自动清理 user_data');
          try {
            await cleanLargeUserData(existingDoc._id, mergedTypeData);
          } catch (cleanErr) {
            console.log('[pushAll] cleanLargeUserData 失败:', cleanErr.message);
          }
          // 用字段路径更新标量（globalData/globalBusinessData），避免整体覆盖 typeData 超限
          var scalarUpdate = {
            globalData: mergedGlobal,
            'globalBusinessData': mergedBusiness,
            updated_at: db.serverDate()
          };
          try {
            await db.collection("user_data").doc(existingDoc._id).update({ data: scalarUpdate });
            return { code: 0, msg: "同步成功（仅标量，typeData 过大已自动清理）" };
          } catch (scalarErr) {
            return { code: -1, msg: "同步失败", err: scalarErr.message };
          }
        }
      }

      await db.collection("user_data").doc(existingDoc._id).update({ data: doc });
    } else {
      // 新建文档：手动写入 _openid（云函数 admin 身份 add 不自动注入）
      doc = {
        _openid: openid,
        globalData: incomingGlobal,
        typeData: incomingTypeData,
        globalBusinessData: incomingBusiness,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      };
      await db.collection("user_data").add({ data: doc });
    }

    return { code: 0, msg: "同步成功" };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection();
      try {
        var doc2 = {
          _openid: openid,
          globalData: data.globalData || {},
          typeData: data.typeData || {},
          globalBusinessData: data.globalBusinessData || {},
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        };
        await db.collection("user_data").add({ data: doc2 });
        return { code: 0, msg: "同步成功" };
      } catch (retryErr) {
        return { code: -1, msg: "同步失败(重试)", err: retryErr.message };
      }
    }
    return { code: -1, msg: "同步失败", err: e.message };
  }
}
