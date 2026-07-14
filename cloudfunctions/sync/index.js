const cloud = require("wx-server-sdk");
const auth = require("./auth.js");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 全量数据同步云函数（方案N：user_data 全拆分）
 *
 * 数据存储在 3 个独立集合中（每用户一个文档，按 _openid）：
 *   - progress_data：globalData + typeData.{completedSubs, subStageStatus, customSubs}
 *   - budget_data：typeData.{budgetData, bookkeepingSummary}
 *   - misc_data：todoCheckStatus + almanacFamilyMembers
 *
 * 每个 action 都有对应的 migrateFromUserData，首次调用时自动迁移历史数据。
 *
 * 向后兼容：pullAll/pushAll 保留，内部聚合调用三个子函数。
 *
 * _openid 策略：所有新集合统一用 _openid（带下划线），与 user_data/inspirations/workers 一致。
 * add 时手动写 _openid（云函数 admin 身份 add 不自动注入）。
 *
 * 已拆分到其他云函数的集合（不在本云函数管理）：
 *   - inspirations → inspiration 云函数
 *   - workers → worker 云函数
 *   - bookkeeping（明细记录）→ bookkeeping 云函数
 *   - checklist_results/checklist_custom/latest_reports/check_results/inspection_reports → checklist 云函数
 */

// 确保集合存在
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

// V1.14：查询当前用户的 family_id（从 users 集合）
async function getUserFamilyId(openid) {
  if (!openid) return "";
  try {
    var res = await db.collection("users").where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0) {
      return res.data[0].family_id || "";
    }
  } catch (e) {}
  return "";
}

// V1.14.1：查询当前用户的 family_id + family_joined_at
// family_joined_at 用于 mergeFamilyProgress 中过滤"加入家庭组前的 pending"状态
async function getUserFamilyInfo(openid) {
  if (!openid) return { family_id: "", family_joined_at: 0 };
  try {
    var res = await db.collection("users").where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0) {
      return {
        family_id: res.data[0].family_id || "",
        family_joined_at: res.data[0].family_joined_at || 0
      };
    }
  } catch (e) {}
  return { family_id: "", family_joined_at: 0 };
}

// V1.14 G-5：subStageStatus 合并策略
// 状态优先级：completed > in_progress > pending
var STATUS_PRIORITY = { completed: 3, in_progress: 2, pending: 1 };

// V1.14 G-5：子阶段状态合并
// 合并策略：
//   - 双方都有时间戳 → 取最新修改为准（家庭组共同维护，任何人可改任何状态）
//   - 双方都无时间戳（历史数据/首次合并）→ 按优先级合并（completed > in_progress > pending）
//   - 一方有时间戳 → 有时间戳的优先（更新过）
// V1.14.1："加入家庭组前的 pending 过滤"由 mergeFamilyProgress 中 selfFamilyJoinedAt 参数处理
//   此函数只负责纯粹的按时间戳/优先级合并，不再包含 skipTargetPending 逻辑
function mergeSubStageStatus(target, source, targetUpdated, sourceUpdated) {
  if (!target) return source || {};
  if (!source) return target;
  targetUpdated = targetUpdated || {};
  sourceUpdated = sourceUpdated || {};

  var merged = {};
  var allKeys = {};
  for (var k in target) { if (target.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in source) { if (source.hasOwnProperty(k2)) allKeys[k2] = true; }

  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var tVal = target[key];
    var sVal = source[key];
    var tTime = targetUpdated[key] || 0;
    var sTime = sourceUpdated[key] || 0;

    if (tVal === undefined && sVal !== undefined) {
      merged[key] = sVal;
    } else if (sVal === undefined && tVal !== undefined) {
      merged[key] = tVal;
    } else if (tTime === 0 && sTime === 0) {
      // 双方都无时间戳（历史数据/首次合并）→ 按优先级合并
      var tPri = STATUS_PRIORITY[tVal] || 0;
      var sPri = STATUS_PRIORITY[sVal] || 0;
      merged[key] = sPri > tPri ? sVal : tVal;
    } else {
      // 有时间戳 → 最新修改为准
      merged[key] = sTime > tTime ? sVal : tVal;
    }
  }
  return merged;
}

// V1.14：合并子阶段时间戳（取较大值，保留最新修改记录）
function mergeSubStageUpdatedAt(target, source) {
  target = target || {};
  source = source || {};
  var merged = {};
  var allKeys = {};
  for (var k in target) { if (target.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in source) { if (source.hasOwnProperty(k2)) allKeys[k2] = true; }
  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var t = target[key] || 0;
    var s = source[key] || 0;
    merged[key] = Math.max(t, s);
  }
  return merged;
}

// V1.14 G-5：进度数据合并（家庭组多成员进度合并）
// 合并 typeData 的 completedSubs（并集）、subStageStatus（按优先级）、customSubs（并集）
// globalData 合并：progress_start_date 取最早值
// V1.14.1 新增 selfFamilyJoinedAt 参数：
//   过滤本人加入家庭组前的 pending 状态（时间戳 < family_joined_at）
//   场景：C 加入前水电=pending(t=1000)，加入后 joined_at=2000，A/B 水电=in_progress(t=800)
//   原逻辑：C 的 pending(t=1000) 时间戳更新 → 保留 pending（错误，水电进度不同步）
//   新逻辑：C 的 pending(t=1000) < joined_at(2000) → 移除，A/B 的 in_progress 正常同步
//   不影响"加入后主动取消"：加入后的 pending(t=2500) >= joined_at(2000) → 保留
function mergeFamilyProgress(selfData, familyDataList, selfFamilyJoinedAt) {
  if (!familyDataList || familyDataList.length === 0) return selfData;
  var mergedGlobal = (selfData && selfData.globalData) ? JSON.parse(JSON.stringify(selfData.globalData)) : {};
  var mergedTypeData = (selfData && selfData.typeData) ? JSON.parse(JSON.stringify(selfData.typeData)) : {};

  // V1.14.1：清除本人加入家庭组前的 pending 状态
  // 这些 pending 是加入前初始化创建的（时间戳 < family_joined_at），不代表主动操作意图
  // 清除后，家庭组的 in_progress/completed 可以正常同步
  if (selfFamilyJoinedAt) {
    for (var jt in mergedTypeData) {
      if (!mergedTypeData.hasOwnProperty(jt)) continue;
      var jtd = mergedTypeData[jt];
      if (!jtd || !jtd.subStageStatus) continue;
      var jStatus = jtd.subStageStatus;
      var jUpdated = jtd.subStageUpdatedAt || {};
      var jChanged = false;
      for (var jKey in jStatus) {
        if (!jStatus.hasOwnProperty(jKey)) continue;
        if (jStatus[jKey] === 'pending') {
          var jTime = jUpdated[jKey] || 0;
          // 只清除有时间戳且时间戳早于加入时间的 pending
          // 无时间戳的 pending 由后续优先级合并自然处理（pending < in_progress）
          if (jTime && jTime < selfFamilyJoinedAt) {
            delete jStatus[jKey];
            delete jUpdated[jKey];
            jChanged = true;
          }
        }
      }
      if (jChanged) {
        jtd.subStageStatus = jStatus;
        jtd.subStageUpdatedAt = jUpdated;
      }
    }
  }

  for (var i = 0; i < familyDataList.length; i++) {
    var famData = familyDataList[i];
    if (!famData) continue;

    // globalData 合并：progress_start_date 取最早值
    if (famData.globalData) {
      if (famData.globalData.progress_start_date) {
        var existingDate = mergedGlobal.progress_start_date;
        var famDate = famData.globalData.progress_start_date;
        if (!existingDate || famDate < existingDate) {
          mergedGlobal.progress_start_date = famDate;
        }
      }
      // 其他标量字段：保留本人值，不覆盖
    }

    // typeData 合并：按装修类型合并 completedSubs/subStageStatus/customSubs
    if (famData.typeData) {
      for (var typeKey in famData.typeData) {
        if (!famData.typeData.hasOwnProperty(typeKey)) continue;
        var famTd = famData.typeData[typeKey] || {};
        var selfTd = mergedTypeData[typeKey] || {};
        // completedSubs 取并集（数组去重）
        var selfCompleted = selfTd.completedSubs || [];
        var famCompleted = famTd.completedSubs || [];
        var completedSet = {};
        for (var c1 = 0; c1 < selfCompleted.length; c1++) {
          completedSet[selfCompleted[c1]] = true;
        }
        for (var c2 = 0; c2 < famCompleted.length; c2++) {
          completedSet[famCompleted[c2]] = true;
        }
        var mergedCompleted = Object.keys(completedSet);

        // subStageStatus 按时间戳合并（无时间戳回退优先级）
        var mergedStatus = mergeSubStageStatus(selfTd.subStageStatus, famTd.subStageStatus, selfTd.subStageUpdatedAt, famTd.subStageUpdatedAt);
        // subStageUpdatedAt 取较大值
        var mergedUpdatedAt = mergeSubStageUpdatedAt(selfTd.subStageUpdatedAt, famTd.subStageUpdatedAt);

        // customSubs 取并集（按 _id/id 去重）
        var selfCustom = selfTd.customSubs || [];
        var famCustom = famTd.customSubs || [];
        var customMap = {};
        var mergedCustom = [];
        for (var s1 = 0; s1 < selfCustom.length; s1++) {
          var sid = selfCustom[s1]._id || selfCustom[s1].id || ('__self_idx_' + s1);
          if (customMap[sid] === undefined) {
            mergedCustom.push(selfCustom[s1]);
            customMap[sid] = mergedCustom.length - 1;
          }
        }
        for (var s2 = 0; s2 < famCustom.length; s2++) {
          // 无 id 项也用兜底 key 去重，避免重复堆积
          var fid = famCustom[s2]._id || famCustom[s2].id || ('__fam_idx_' + i + '_' + s2);
          if (customMap[fid] !== undefined) {
            // 已存在，深度合并
            mergedCustom[customMap[fid]] = deepMerge(mergedCustom[customMap[fid]], famCustom[s2]);
          } else {
            mergedCustom.push(famCustom[s2]);
            customMap[fid] = mergedCustom.length - 1;
          }
        }

        // V1.14 修复：非覆盖式合并，保留 typeData 原有其他字段（如 currentStageIndex 等）
        mergedTypeData[typeKey] = mergedTypeData[typeKey] || {};
        mergedTypeData[typeKey].completedSubs = mergedCompleted;
        mergedTypeData[typeKey].subStageStatus = mergedStatus;
        mergedTypeData[typeKey].subStageUpdatedAt = mergedUpdatedAt;
        mergedTypeData[typeKey].customSubs = mergedCustom;
      }
    }
  }

  return { globalData: mergedGlobal, typeData: mergedTypeData };
}

// 递归去重对象内所有数组（修复历史 mergeArrayById bug 导致的数组膨胀）
function deduplicateArraysInObj(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    // 原始类型数组：按值去重
    if (obj.length > 0 && typeof obj[0] !== 'object' && obj[0] !== null) {
      var seen = {};
      var deduped = [];
      for (var i = 0; i < obj.length; i++) {
        var val = String(obj[i]);
        if (!seen[val]) {
          deduped.push(obj[i]);
          seen[val] = true;
        }
      }
      return deduped;
    }
    // 对象数组：按 _id/id 去重
    var idMap = {};
    var deduped2 = [];
    for (var j = 0; j < obj.length; j++) {
      var id = obj[j]._id || obj[j].id || ('__idx_' + j);
      if (idMap[id] === undefined) {
        deduped2.push(deduplicateArraysInObj(obj[j]));
        idMap[id] = deduped2.length - 1;
      }
    }
    return deduped2;
  }
  // 普通对象：递归处理
  var result = {};
  for (var key in obj) {
    if (obj.hasOwnProperty(key)) {
      result[key] = deduplicateArraysInObj(obj[key]);
    }
  }
  return result;
}

// 检测文档大小，如果超过阈值则去重清理并写回
// 返回清理后的文档（或原始文档如果不需要清理）；清理失败或仍超限返回 null（前端用本地数据兜底）
async function trimDocumentIfTooLarge(collectionName, doc, thresholdBytes) {
  if (!doc) return doc;
  var size = Buffer.byteLength(JSON.stringify(doc), 'utf8');
  if (size <= thresholdBytes) return doc;

  console.log('[trimDocument] ' + collectionName + ' 文档过大: ' + Math.round(size / 1024) + 'KB，开始去重清理');
  var trimmed = deduplicateArraysInObj(doc);
  var trimmedSize = Buffer.byteLength(JSON.stringify(trimmed), 'utf8');
  console.log('[trimDocument] 去重后: ' + Math.round(trimmedSize / 1024) + 'KB');

  // 写回清理后的文档
  try {
    var updateData = {};
    for (var key in trimmed) {
      if (key !== '_id' && key !== '_openid' && trimmed.hasOwnProperty(key)) {
        updateData[key] = trimmed[key];
      }
    }
    updateData.updated_at = db.serverDate();
    await db.collection(collectionName).doc(doc._id).update({ data: updateData });
    console.log('[trimDocument] 已写回清理后的文档');
    // 清理后仍超限（可能是大对象非数组膨胀），返回 null 避免响应超限
    if (trimmedSize > thresholdBytes) {
      console.log('[trimDocument] 清理后仍超限，返回 null');
      return null;
    }
    return trimmed;
  } catch (e) {
    console.log('[trimDocument] 写回失败:', e.message);
    return null; // 写回失败，返回 null 避免返回大文档
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.action) {
    // 方案N：三个独立集合的 pull/push
    case "pullProgress":
      return await pullProgress(openid);
    case "pushProgress":
      return await pushProgress(openid, event.data);
    case "pullBudget":
      return await pullBudget(openid);
    case "pushBudget":
      return await pushBudget(openid, event.data);
    case "pullMisc":
      return await pullMisc(openid);
    case "pushMisc":
      return await pushMisc(openid, event.data);
    // 向后兼容：聚合调用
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

// ==================== progress_data 集合 ====================
// 存储进度相关数据：globalData + typeData.{completedSubs, subStageStatus, customSubs}
// 每用户一个文档，按 _openid

async function pullProgress(openid) {
  if (!openid) return { code: -1, msg: "无 openid" };
  try {
    await ensureCollection("progress_data");
    var res = await db.collection("progress_data").where({ _openid: openid }).limit(1).get();
    // 方案R：progress_data 为空时触发完整迁移（migrateAllFromUserData 分步迁移 progress/budget/misc）
    // 只在 pullProgress 触发，pullBudget/pullMisc 不触发，避免并发迁移
    if (res.data.length === 0) {
      try {
        console.log('[pullProgress] progress_data 为空，触发完整迁移, openid:', openid);
        await migrateAllFromUserData(openid);
        // 迁移后重新查询
        res = await db.collection("progress_data").where({ _openid: openid }).limit(1).get();
      } catch (e) {
        console.log('[pullProgress] 迁移异常:', e.message);
      }
    }

    var selfData = null;
    var selfDocBackup = null; // V1.14：备份本人文档，用于家庭合并超限时降级
    if (res.data.length > 0) {
      var doc = res.data[0];
      // 自动清理：如果文档超限（> 512KB），去重数组并写回；清理后仍超限返回 null
      doc = await trimDocumentIfTooLarge("progress_data", doc, 512 * 1024);
      if (doc) {
        selfData = {
          globalData: doc.globalData || {},
          typeData: doc.typeData || {}
        };
        selfDocBackup = { globalData: doc.globalData || {}, typeData: doc.typeData || {} };
      }
    }

    // V1.14：家庭组共享进度合并
    // 拉取家庭组其他成员的 progress_data，按 G-5 合并策略合并
    // V1.14.1：同时获取 family_joined_at，用于过滤本人加入前的 pending 状态
    var familyInfo = await getUserFamilyInfo(openid);
    var familyId = familyInfo.family_id;
    var familyJoinedAt = familyInfo.family_joined_at;
    if (familyId) {
      try {
        // 查询家庭组中所有 family_id 匹配的进度文档（排除本人）
        var famQuery = auth.buildFamilyOrOwnerQuery("progress_data", openid, familyId, _);
        var famRes = await db.collection("progress_data").where(famQuery).get();
        var familyDataList = [];
        for (var i = 0; i < famRes.data.length; i++) {
          var famDoc = famRes.data[i];
          // 排除本人文档（已在 selfData 中）
          if (famDoc._openid === openid) continue;
          familyDataList.push({
            globalData: famDoc.globalData || {},
            typeData: famDoc.typeData || {}
          });
        }
        if (familyDataList.length > 0) {
          selfData = mergeFamilyProgress(selfData || { globalData: {}, typeData: {} }, familyDataList, familyJoinedAt);
          selfData.family_shared = true;
          // V1.14 修复：合并后检查响应体积，防止 1M 超限
          var mergedSize = 0;
          try {
            mergedSize = Buffer.byteLength(JSON.stringify(selfData));
          } catch (e) {
            mergedSize = 0;
          }
          // 阈值 800KB（留余量给外层响应结构）
          if (mergedSize > 800 * 1024) {
            console.log('[pullProgress] 家庭合并后体积过大:', mergedSize, '字节，降级返回本人数据');
            // 降级：只返回本人数据，不合并家庭组数据
            selfData = selfDocBackup;
            if (selfData) selfData.family_merge_skipped = true;
          }
        }
      } catch (famErr) {
        console.log('[pullProgress] 家庭组合并异常:', famErr.message);
      }
    }

    if (selfData) {
      return { code: 0, data: selfData };
    }
    return { code: 0, data: null };
  } catch (e) {
    return { code: -1, msg: "拉取进度数据失败", err: e.message };
  }
}

async function pushProgress(openid, data) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!data) return { code: -1, msg: "无数据" };
  try {
    await ensureCollection("progress_data");
    var incomingGlobal = data.globalData || {};
    var incomingTypeData = data.typeData || {};

    // V1.14：拉取 family_id（若有家庭组则写入 family_id 实现共享）
    var familyId = await getUserFamilyId(openid);

    var existing = await db.collection("progress_data").where({ _openid: openid }).limit(1).get();
    if (existing.data.length > 0) {
      var existingDoc = existing.data[0];
      var mergedGlobal = deepMerge(existingDoc.globalData || {}, incomingGlobal);
      var mergedTypeData = deepMerge(existingDoc.typeData || {}, incomingTypeData);
      // 清理可能的数组膨胀（修复历史 mergeArrayById bug）
      mergedGlobal = deduplicateArraysInObj(mergedGlobal);
      mergedTypeData = deduplicateArraysInObj(mergedTypeData);
      // 二次检测：合并去重后仍超 512KB，强制只保留标量字段（避免写入大文档）
      var mergedSize = Buffer.byteLength(JSON.stringify({ globalData: mergedGlobal, typeData: mergedTypeData }), 'utf8');
      if (mergedSize > 512 * 1024) {
        console.log('[pushProgress] 合并后仍超限(' + Math.round(mergedSize / 1024) + 'KB)，只更新标量字段');
        var scalarOnly = {};
        for (var sg in mergedGlobal) {
          if (typeof mergedGlobal[sg] !== 'object' || mergedGlobal[sg] === null) {
            scalarOnly[sg] = mergedGlobal[sg];
          }
        }
        await db.collection("progress_data").doc(existingDoc._id).update({
          data: { globalData: scalarOnly, family_id: familyId || "", updated_at: db.serverDate() }
        });
        return { code: 0, msg: "进度数据同步成功（已裁剪大字段）" };
      }
      await db.collection("progress_data").doc(existingDoc._id).update({
        data: {
          globalData: mergedGlobal,
          typeData: mergedTypeData,
          // V1.14：同步更新 family_id（用户可能刚加入/退出家庭组）
          family_id: familyId || "",
          updated_at: db.serverDate()
        }
      });
    } else {
      // 新建文档：手动写 _openid
      await db.collection("progress_data").add({
        data: {
          _openid: openid,
          // V1.14：家庭共享字段
          family_id: familyId || "",
          globalData: incomingGlobal,
          typeData: incomingTypeData,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }
    return { code: 0, msg: "进度数据同步成功" };
  } catch (e) {
    return { code: -1, msg: "同步进度数据失败", err: e.message };
  }
}

// 迁移 user_data 的进度数据到 progress_data
// 幂等：已有 progress_data 文档则合并，没有则新建；成功后从 user_data 删除对应字段
async function migrateProgressFromUserData(openid) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return false;
    var userDataDoc = userDataRes.data[0];

    var hasGlobalData = userDataDoc.globalData && Object.keys(userDataDoc.globalData).length > 0;
    var hasTypeData = false;
    var progressFields = ['completedSubs', 'subStageStatus', 'subStageUpdatedAt', 'customSubs'];
    if (userDataDoc.typeData) {
      var types = Object.keys(userDataDoc.typeData);
      for (var i = 0; i < types.length; i++) {
        var td = userDataDoc.typeData[types[i]];
        if (!td) continue;
        for (var f = 0; f < progressFields.length; f++) {
          if (td[progressFields[f]] !== undefined) { hasTypeData = true; break; }
        }
        if (hasTypeData) break;
      }
    }
    if (!hasGlobalData && !hasTypeData) return false;

    // 迁移到 progress_data
    var progressExisting = await db.collection('progress_data').where({ _openid: openid }).limit(1).get();
    var mergedGlobal = hasGlobalData ? (userDataDoc.globalData || {}) : {};
    var mergedTypeData = {};
    if (hasTypeData) {
      var pTypes = Object.keys(userDataDoc.typeData);
      for (var t = 0; t < pTypes.length; t++) {
        var ptd = userDataDoc.typeData[pTypes[t]];
        if (!ptd) continue;
        var newTd = {};
        for (var pf = 0; pf < progressFields.length; pf++) {
          if (ptd[progressFields[pf]] !== undefined) {
            newTd[progressFields[pf]] = ptd[progressFields[pf]];
          }
        }
        if (Object.keys(newTd).length > 0) mergedTypeData[pTypes[t]] = newTd;
      }
    }

    if (progressExisting.data.length > 0) {
      var pDoc = progressExisting.data[0];
      var existingGlobal = deepMerge(pDoc.globalData || {}, mergedGlobal);
      var existingTypeData = deepMerge(pDoc.typeData || {}, mergedTypeData);
      await db.collection('progress_data').doc(pDoc._id).update({
        data: { globalData: existingGlobal, typeData: existingTypeData, updated_at: db.serverDate() }
      });
    } else {
      await db.collection('progress_data').add({
        data: {
          _openid: openid,
          globalData: mergedGlobal,
          typeData: mergedTypeData,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }

    // 从 user_data 删除已迁移的字段
    var removeData = { updated_at: db.serverDate() };
    if (hasGlobalData) {
      removeData['globalData'] = _.remove();
    }
    if (hasTypeData) {
      var rTypes = Object.keys(userDataDoc.typeData);
      for (var rt = 0; rt < rTypes.length; rt++) {
        for (var rf = 0; rf < progressFields.length; rf++) {
          removeData['typeData.' + rTypes[rt] + '.' + progressFields[rf]] = _.remove();
        }
      }
    }
    await db.collection('user_data').doc(userDataDoc._id).update({ data: removeData });
    console.log('[migrateProgress] 已迁移进度数据, openid:', openid);
    return true;
  } catch (e) {
    console.log('[migrateProgress] 异常:', e.message);
    return false;
  }
}

// ==================== budget_data 集合 ====================
// 存储预算数据：typeData.{budgetData, bookkeepingSummary}
// 每用户一个文档，按 _openid

async function pullBudget(openid) {
  if (!openid) return { code: -1, msg: "无 openid" };
  try {
    await ensureCollection("budget_data");
    // V1.14：家庭组共享 - 优先查 family_id 匹配的预算（户主的），fallback 本人
    var familyId = await getUserFamilyId(openid);
    if (familyId) {
      var famRes = await db.collection("budget_data").where({ family_id: familyId }).orderBy("updated_at", "desc").limit(1).get();
      if (famRes.data.length > 0) {
        var famDoc = famRes.data[0];
        famDoc = await trimDocumentIfTooLarge("budget_data", famDoc, 512 * 1024);
        if (!famDoc) return { code: 0, data: null };
        return { code: 0, data: { typeData: famDoc.typeData || {}, family_shared: true } };
      }
    }
    // fallback：本人预算
    var res = await db.collection("budget_data").where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0) {
      var doc = res.data[0];
      // 自动清理：如果文档超限（> 512KB），去重数组并写回；清理后仍超限返回 null
      doc = await trimDocumentIfTooLarge("budget_data", doc, 512 * 1024);
      if (!doc) return { code: 0, data: null };
      return { code: 0, data: { typeData: doc.typeData || {} } };
    }
    return { code: 0, data: null };
  } catch (e) {
    return { code: -1, msg: "拉取预算数据失败", err: e.message };
  }
}

async function pushBudget(openid, data) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!data) return { code: -1, msg: "无数据" };
  try {
    await ensureCollection("budget_data");
    var incomingTypeData = data.typeData || {};

    // V1.14：拉取 family_id（若有家庭组则写入 family_id 实现共享）
    var familyId = await getUserFamilyId(openid);

    var existing = await db.collection("budget_data").where({ _openid: openid }).limit(1).get();
    if (existing.data.length > 0) {
      var existingDoc = existing.data[0];
      var mergedTypeData = deepMerge(existingDoc.typeData || {}, incomingTypeData);
      // 清理可能的数组膨胀（修复历史 mergeArrayById bug）
      mergedTypeData = deduplicateArraysInObj(mergedTypeData);
      // 二次检测：合并去重后仍超 512KB，跳过本次写入（避免写入大文档）
      var mergedSize = Buffer.byteLength(JSON.stringify({ typeData: mergedTypeData }), 'utf8');
      if (mergedSize > 512 * 1024) {
        console.log('[pushBudget] 合并后仍超限(' + Math.round(mergedSize / 1024) + 'KB)，跳过本次写入');
        return { code: 0, msg: "预算数据已跳过（超限保护）" };
      }
      await db.collection("budget_data").doc(existingDoc._id).update({
        data: {
          typeData: mergedTypeData,
          // V1.14：同步更新 family_id
          family_id: familyId || "",
          updated_at: db.serverDate()
        }
      });
    } else {
      await db.collection("budget_data").add({
        data: {
          _openid: openid,
          // V1.14：家庭共享字段
          family_id: familyId || "",
          typeData: incomingTypeData,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }
    return { code: 0, msg: "预算数据同步成功" };
  } catch (e) {
    return { code: -1, msg: "同步预算数据失败", err: e.message };
  }
}

async function migrateBudgetFromUserData(openid) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return false;
    var userDataDoc = userDataRes.data[0];
    if (!userDataDoc.typeData) return false;

    var budgetFields = ['budgetData', 'bookkeepingSummary'];
    var mergedTypeData = {};
    var hasBudget = false;
    var typesWithData = [];
    var types = Object.keys(userDataDoc.typeData);
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (!td) continue;
      var newTd = {};
      for (var f = 0; f < budgetFields.length; f++) {
        if (td[budgetFields[f]] !== undefined) {
          newTd[budgetFields[f]] = td[budgetFields[f]];
          hasBudget = true;
        }
      }
      if (Object.keys(newTd).length > 0) {
        mergedTypeData[types[i]] = newTd;
        typesWithData.push(types[i]);
      }
    }
    if (!hasBudget) return false;

    var budgetExisting = await db.collection('budget_data').where({ _openid: openid }).limit(1).get();
    if (budgetExisting.data.length > 0) {
      var bDoc = budgetExisting.data[0];
      var existingTypeData = deepMerge(bDoc.typeData || {}, mergedTypeData);
      await db.collection('budget_data').doc(bDoc._id).update({
        data: { typeData: existingTypeData, updated_at: db.serverDate() }
      });
    } else {
      await db.collection('budget_data').add({
        data: {
          _openid: openid,
          typeData: mergedTypeData,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }

    // 从 user_data 删除
    var removeData = { updated_at: db.serverDate() };
    for (var t = 0; t < typesWithData.length; t++) {
      for (var bf = 0; bf < budgetFields.length; bf++) {
        removeData['typeData.' + typesWithData[t] + '.' + budgetFields[bf]] = _.remove();
      }
    }
    await db.collection('user_data').doc(userDataDoc._id).update({ data: removeData });
    console.log('[migrateBudget] 已迁移预算数据, openid:', openid);
    return true;
  } catch (e) {
    console.log('[migrateBudget] 异常:', e.message);
    return false;
  }
}

// ==================== misc_data 集合 ====================
// 存储杂项数据：todoCheckStatus + almanacFamilyMembers
// 每用户一个文档，按 _openid

async function pullMisc(openid) {
  if (!openid) return { code: -1, msg: "无 openid" };
  try {
    await ensureCollection("misc_data");
    // 方案R：迁移只在 pullProgress 触发（migrateAllFromUserData），pullMisc 不触发，避免并发迁移
    var res = await db.collection("misc_data").where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0) {
      var doc = res.data[0];
      // 自动清理：如果文档超限（> 512KB），去重数组并写回；清理后仍超限返回 null
      doc = await trimDocumentIfTooLarge("misc_data", doc, 512 * 1024);
      if (!doc) return { code: 0, data: null };
      return {
        code: 0,
        data: {
          todoCheckStatus: doc.todoCheckStatus || {},
          almanacFamilyMembers: doc.almanacFamilyMembers || []
        }
      };
    }
    return { code: 0, data: null };
  } catch (e) {
    return { code: -1, msg: "拉取杂项数据失败", err: e.message };
  }
}

async function pushMisc(openid, data) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!data) return { code: -1, msg: "无数据" };
  try {
    await ensureCollection("misc_data");
    var todoCheckStatus = data.todoCheckStatus || {};
    var almanacFamilyMembers = data.almanacFamilyMembers || [];

    var existing = await db.collection("misc_data").where({ _openid: openid }).limit(1).get();
    if (existing.data.length > 0) {
      var existingDoc = existing.data[0];
      var mergedTodo = deepMerge(existingDoc.todoCheckStatus || {}, todoCheckStatus);
      var mergedFamily = mergeArrayById(existingDoc.almanacFamilyMembers || [], almanacFamilyMembers);
      // 清理可能的数组膨胀（修复历史 mergeArrayById bug）
      mergedTodo = deduplicateArraysInObj(mergedTodo);
      mergedFamily = deduplicateArraysInObj(mergedFamily);
      // 二次检测：合并去重后仍超 512KB，跳过本次写入（避免写入大文档）
      var mergedSize = Buffer.byteLength(JSON.stringify({ todoCheckStatus: mergedTodo, almanacFamilyMembers: mergedFamily }), 'utf8');
      if (mergedSize > 512 * 1024) {
        console.log('[pushMisc] 合并后仍超限(' + Math.round(mergedSize / 1024) + 'KB)，跳过本次写入');
        return { code: 0, msg: "杂项数据已跳过（超限保护）" };
      }
      await db.collection("misc_data").doc(existingDoc._id).update({
        data: {
          todoCheckStatus: mergedTodo,
          almanacFamilyMembers: mergedFamily,
          updated_at: db.serverDate()
        }
      });
    } else {
      await db.collection("misc_data").add({
        data: {
          _openid: openid,
          todoCheckStatus: todoCheckStatus,
          almanacFamilyMembers: almanacFamilyMembers,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }
    return { code: 0, msg: "杂项数据同步成功" };
  } catch (e) {
    return { code: -1, msg: "同步杂项数据失败", err: e.message };
  }
}

async function migrateMiscFromUserData(openid) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return false;
    var userDataDoc = userDataRes.data[0];
    var gbd = userDataDoc.globalBusinessData;
    if (!gbd) return false;

    var hasTodo = gbd.todoCheckStatus !== undefined;
    var hasFamily = gbd.almanacFamilyMembers !== undefined;
    if (!hasTodo && !hasFamily) return false;

    var todoCheckStatus = hasTodo ? (gbd.todoCheckStatus || {}) : {};
    var almanacFamilyMembers = hasFamily ? (gbd.almanacFamilyMembers || []) : [];

    var miscExisting = await db.collection('misc_data').where({ _openid: openid }).limit(1).get();
    if (miscExisting.data.length > 0) {
      var mDoc = miscExisting.data[0];
      var mergedTodo = hasTodo ? deepMerge(mDoc.todoCheckStatus || {}, todoCheckStatus) : (mDoc.todoCheckStatus || {});
      var mergedFamily = hasFamily ? mergeArrayById(mDoc.almanacFamilyMembers || [], almanacFamilyMembers) : (mDoc.almanacFamilyMembers || []);
      await db.collection('misc_data').doc(mDoc._id).update({
        data: { todoCheckStatus: mergedTodo, almanacFamilyMembers: mergedFamily, updated_at: db.serverDate() }
      });
    } else {
      await db.collection('misc_data').add({
        data: {
          _openid: openid,
          todoCheckStatus: todoCheckStatus,
          almanacFamilyMembers: almanacFamilyMembers,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      });
    }

    // 从 user_data 删除
    var removeData = { updated_at: db.serverDate() };
    if (hasTodo) removeData['globalBusinessData.todoCheckStatus'] = _.remove();
    if (hasFamily) removeData['globalBusinessData.almanacFamilyMembers'] = _.remove();
    await db.collection('user_data').doc(userDataDoc._id).update({ data: removeData });
    console.log('[migrateMisc] 已迁移杂项数据, openid:', openid);
    return true;
  } catch (e) {
    console.log('[migrateMisc] 异常:', e.message);
    return false;
  }
}

// ==================== 统一迁移（方案P：分步独立执行）====================
// 解决方案N的并发迁移问题：pullAll 的 Promise.all 会让三个子函数各自 migrate，
// 导致同时读 user_data 4MB 三次 + 三个并发 update 冲突，引发超时和响应超限。
//
// 方案P 改进：只读一次 user_data，分3步独立执行，每步独立提交（写新集合 + 删 user_data 对应字段）。
// - 任一步失败只跳过该步，不影响其他步
// - 已迁移字段从 user_data 删除，下次自然跳过（幂等）
// - 避免"部分成功 + 不再迁移"的遗漏风险
//
// 返回值：{ progress: bool, budget: bool, misc: bool } 表示各步是否迁移了数据

async function migrateAllFromUserData(openid) {
  var result = { progress: false, budget: false, misc: false };
  if (!openid) return result;
  try {
    // 只读一次 user_data（缓存到内存，三步共用）
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return result;
    var userDataDoc = userDataRes.data[0];
    var userDocId = userDataDoc._id;

    await ensureCollection('progress_data');
    await ensureCollection('budget_data');
    await ensureCollection('misc_data');

    // ===== 步骤1：迁移 progress（globalData + typeData.{progressFields}）=====
    try {
      result.progress = await migrateProgressStep(openid, userDataDoc, userDocId);
    } catch (e) {
      console.log('[migrateAll] step1 progress 异常:', e.message);
    }

    // ===== 步骤2：迁移 budget（typeData.{budgetFields}）=====
    try {
      result.budget = await migrateBudgetStep(openid, userDataDoc, userDocId);
    } catch (e) {
      console.log('[migrateAll] step2 budget 异常:', e.message);
    }

    // ===== 步骤3：迁移 misc（todoCheckStatus + almanacFamilyMembers）=====
    try {
      result.misc = await migrateMiscStep(openid, userDataDoc, userDocId);
    } catch (e) {
      console.log('[migrateAll] step3 misc 异常:', e.message);
    }

    console.log('[migrateAll] 分步迁移完成, openid:', openid, result);
    return result;
  } catch (e) {
    console.log('[migrateAll] 异常:', e.message);
    return result;
  }
}

// 步骤1：迁移 progress_data（globalData + typeData.{completedSubs, subStageStatus, customSubs}）
// 独立提交：写 progress_data 成功后立即从 user_data 删除对应字段
async function migrateProgressStep(openid, userDataDoc, userDocId) {
  var progressFields = ['completedSubs', 'subStageStatus', 'subStageUpdatedAt', 'customSubs'];
  var hasGlobalData = userDataDoc.globalData && Object.keys(userDataDoc.globalData).length > 0;

  var hasProgressTypeData = false;
  var mergedProgressTypeData = {};
  var typesWithData = [];
  if (userDataDoc.typeData) {
    var types = Object.keys(userDataDoc.typeData);
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (!td) continue;
      var pTd = {};
      for (var pf = 0; pf < progressFields.length; pf++) {
        if (td[progressFields[pf]] !== undefined) {
          pTd[progressFields[pf]] = td[progressFields[pf]];
          hasProgressTypeData = true;
        }
      }
      if (Object.keys(pTd).length > 0) {
        mergedProgressTypeData[types[i]] = pTd;
        typesWithData.push(types[i]);
      }
    }
  }

  if (!hasGlobalData && !hasProgressTypeData) return false;

  // 写 progress_data（add 或 update）
  var mergedGlobal = hasGlobalData ? (userDataDoc.globalData || {}) : {};
  var existing = await db.collection('progress_data').where({ _openid: openid }).limit(1).get();
  if (existing.data.length > 0) {
    var pDoc = existing.data[0];
    var finalGlobal = deepMerge(pDoc.globalData || {}, mergedGlobal);
    var finalTypeData = deepMerge(pDoc.typeData || {}, mergedProgressTypeData);
    await db.collection('progress_data').doc(pDoc._id).update({
      data: { globalData: finalGlobal, typeData: finalTypeData, updated_at: db.serverDate() }
    });
  } else {
    await db.collection('progress_data').add({
      data: {
        _openid: openid,
        globalData: mergedGlobal,
        typeData: mergedProgressTypeData,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    });
  }

  // 写入成功后，从 user_data 删除已迁移字段（独立提交）
  var removeData = { updated_at: db.serverDate() };
  if (hasGlobalData) removeData['globalData'] = _.remove();
  for (var t = 0; t < typesWithData.length; t++) {
    for (var pf2 = 0; pf2 < progressFields.length; pf2++) {
      removeData['typeData.' + typesWithData[t] + '.' + progressFields[pf2]] = _.remove();
    }
  }
  await db.collection('user_data').doc(userDocId).update({ data: removeData });
  console.log('[migrateProgress] 已迁移进度数据, openid:', openid);
  return true;
}

// 步骤2：迁移 budget_data（typeData.{budgetData, bookkeepingSummary}）
async function migrateBudgetStep(openid, userDataDoc, userDocId) {
  var budgetFields = ['budgetData', 'bookkeepingSummary'];
  var hasBudgetTypeData = false;
  var mergedBudgetTypeData = {};
  var typesWithData = [];
  if (userDataDoc.typeData) {
    var types = Object.keys(userDataDoc.typeData);
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (!td) continue;
      var bTd = {};
      for (var bf = 0; bf < budgetFields.length; bf++) {
        if (td[budgetFields[bf]] !== undefined) {
          bTd[budgetFields[bf]] = td[budgetFields[bf]];
          hasBudgetTypeData = true;
        }
      }
      if (Object.keys(bTd).length > 0) {
        mergedBudgetTypeData[types[i]] = bTd;
        typesWithData.push(types[i]);
      }
    }
  }

  if (!hasBudgetTypeData) return false;

  // 写 budget_data
  var existing = await db.collection('budget_data').where({ _openid: openid }).limit(1).get();
  if (existing.data.length > 0) {
    var bDoc = existing.data[0];
    var finalTypeData = deepMerge(bDoc.typeData || {}, mergedBudgetTypeData);
    await db.collection('budget_data').doc(bDoc._id).update({
      data: { typeData: finalTypeData, updated_at: db.serverDate() }
    });
  } else {
    await db.collection('budget_data').add({
      data: {
        _openid: openid,
        typeData: mergedBudgetTypeData,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    });
  }

  // 删除 user_data 已迁移字段
  var removeData = { updated_at: db.serverDate() };
  for (var t = 0; t < typesWithData.length; t++) {
    for (var bf2 = 0; bf2 < budgetFields.length; bf2++) {
      removeData['typeData.' + typesWithData[t] + '.' + budgetFields[bf2]] = _.remove();
    }
  }
  await db.collection('user_data').doc(userDocId).update({ data: removeData });
  console.log('[migrateBudget] 已迁移预算数据, openid:', openid);
  return true;
}

// 步骤3：迁移 misc_data（todoCheckStatus + almanacFamilyMembers）
async function migrateMiscStep(openid, userDataDoc, userDocId) {
  var gbd = userDataDoc.globalBusinessData;
  if (!gbd) return false;
  var hasTodo = gbd.todoCheckStatus !== undefined;
  var hasFamily = gbd.almanacFamilyMembers !== undefined;
  if (!hasTodo && !hasFamily) return false;

  var todoCheckStatus = hasTodo ? (gbd.todoCheckStatus || {}) : {};
  var almanacFamilyMembers = hasFamily ? (gbd.almanacFamilyMembers || []) : [];

  // 写 misc_data
  var existing = await db.collection('misc_data').where({ _openid: openid }).limit(1).get();
  if (existing.data.length > 0) {
    var mDoc = existing.data[0];
    var finalTodo = hasTodo ? deepMerge(mDoc.todoCheckStatus || {}, todoCheckStatus) : (mDoc.todoCheckStatus || {});
    var finalFamily = hasFamily ? mergeArrayById(mDoc.almanacFamilyMembers || [], almanacFamilyMembers) : (mDoc.almanacFamilyMembers || []);
    await db.collection('misc_data').doc(mDoc._id).update({
      data: { todoCheckStatus: finalTodo, almanacFamilyMembers: finalFamily, updated_at: db.serverDate() }
    });
  } else {
    await db.collection('misc_data').add({
      data: {
        _openid: openid,
        todoCheckStatus: todoCheckStatus,
        almanacFamilyMembers: almanacFamilyMembers,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    });
  }

  // 删除 user_data 已迁移字段
  var removeData = { updated_at: db.serverDate() };
  if (hasTodo) removeData['globalBusinessData.todoCheckStatus'] = _.remove();
  if (hasFamily) removeData['globalBusinessData.almanacFamilyMembers'] = _.remove();
  await db.collection('user_data').doc(userDocId).update({ data: removeData });
  console.log('[migrateMisc] 已迁移杂项数据, openid:', openid);
  return true;
}

// ==================== 向后兼容：pullAll/pushAll 聚合 ====================
// 内部并行调用三个子函数，返回合并后的数据（格式与旧 user_data 一致）

async function pullAll(openid, event) {
  if (!openid) return { code: -1, msg: "无 openid" };
  try {
    await ensureCollection("progress_data");
    await ensureCollection("budget_data");
    await ensureCollection("misc_data");

    // 方案P：任一集合无数据则触发迁移（按需触发，避免"全空才迁移"的遗漏风险）
    // migrateAllFromUserData 内部会跳过已迁移的部分（已迁移字段已从 user_data 删除）
    var emptyCheck = await Promise.all([
      db.collection("progress_data").where({ _openid: openid }).limit(1).get(),
      db.collection("budget_data").where({ _openid: openid }).limit(1).get(),
      db.collection("misc_data").where({ _openid: openid }).limit(1).get()
    ]);
    var progressEmpty = emptyCheck[0].data.length === 0;
    var budgetEmpty = emptyCheck[1].data.length === 0;
    var miscEmpty = emptyCheck[2].data.length === 0;
    if (progressEmpty || budgetEmpty || miscEmpty) {
      console.log('[pullAll] 部分集合为空，触发迁移 from user_data, openid:', openid,
        'progress/budget/misc:', progressEmpty, budgetEmpty, miscEmpty);
      await migrateAllFromUserData(openid);
    }

    // 并行拉取三个集合
    var results = await Promise.all([
      pullProgress(openid),
      pullBudget(openid),
      pullMisc(openid)
    ]);

    var progressRes = results[0];
    var budgetRes = results[1];
    var miscRes = results[2];

    // 合并为旧 user_data 格式
    var mergedDoc = { globalData: {}, typeData: {}, globalBusinessData: {} };
    var hasAny = false;

    if (progressRes.code === 0 && progressRes.data) {
      mergedDoc.globalData = progressRes.data.globalData || {};
      mergedDoc.typeData = progressRes.data.typeData || {};
      hasAny = true;
    }
    if (budgetRes.code === 0 && budgetRes.data) {
      var bTypeData = budgetRes.data.typeData || {};
      var bTypes = Object.keys(bTypeData);
      for (var i = 0; i < bTypes.length; i++) {
        if (!mergedDoc.typeData[bTypes[i]]) mergedDoc.typeData[bTypes[i]] = {};
        var bTd = bTypeData[bTypes[i]];
        if (bTd.budgetData) mergedDoc.typeData[bTypes[i]].budgetData = bTd.budgetData;
        if (bTd.bookkeepingSummary) mergedDoc.typeData[bTypes[i]].bookkeepingSummary = bTd.bookkeepingSummary;
      }
      hasAny = true;
    }
    if (miscRes.code === 0 && miscRes.data) {
      if (miscRes.data.todoCheckStatus) mergedDoc.globalBusinessData.todoCheckStatus = miscRes.data.todoCheckStatus;
      if (miscRes.data.almanacFamilyMembers) mergedDoc.globalBusinessData.almanacFamilyMembers = miscRes.data.almanacFamilyMembers;
      hasAny = true;
    }

    if (hasAny) {
      console.log('[pullAll] 聚合拉取成功, openid:', openid);
      return { code: 0, data: mergedDoc };
    }
    return { code: 0, data: null };
  } catch (e) {
    console.log('[pullAll] 聚合拉取失败:', e.message);
    return { code: -1, msg: "拉取失败", err: e.message };
  }
}

async function pushAll(openid, data) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!data) return { code: -1, msg: "无数据" };
  try {
    // 拆分 data 为三部分
    var progressData = {
      globalData: data.globalData || {},
      typeData: {}
    };
    var budgetData = { typeData: {} };
    var miscData = {
      todoCheckStatus: (data.globalBusinessData || {}).todoCheckStatus,
      almanacFamilyMembers: (data.globalBusinessData || {}).almanacFamilyMembers
    };

    // 按 type 拆分 typeData
    var incomingTypeData = data.typeData || {};
    var types = Object.keys(incomingTypeData);
    var progressFields = ['completedSubs', 'subStageStatus', 'subStageUpdatedAt', 'customSubs'];
    var budgetFields = ['budgetData', 'bookkeepingSummary'];

    for (var i = 0; i < types.length; i++) {
      var td = incomingTypeData[types[i]];
      if (!td) continue;
      var pTd = {};
      var bTd = {};
      for (var pf = 0; pf < progressFields.length; pf++) {
        if (td[progressFields[pf]] !== undefined) pTd[progressFields[pf]] = td[progressFields[pf]];
      }
      for (var bf = 0; bf < budgetFields.length; bf++) {
        if (td[budgetFields[bf]] !== undefined) bTd[budgetFields[bf]] = td[budgetFields[bf]];
      }
      if (Object.keys(pTd).length > 0) progressData.typeData[types[i]] = pTd;
      if (Object.keys(bTd).length > 0) budgetData.typeData[types[i]] = bTd;
    }

    // 并行推送三个集合
    var results = await Promise.all([
      pushProgress(openid, progressData),
      pushBudget(openid, budgetData),
      pushMisc(openid, miscData)
    ]);

    var allOk = results.every(function(r) { return r.code === 0; });
    if (allOk) {
      console.log('[pushAll] 聚合推送成功, openid:', openid);
      return { code: 0, msg: "同步成功" };
    }
    return { code: -1, msg: "部分同步失败", results: results };
  } catch (e) {
    console.log('[pushAll] 聚合推送失败:', e.message);
    return { code: -1, msg: "同步失败", err: e.message };
  }
}

// ==================== hasData / resetUserData ====================

async function hasData(openid) {
  try {
    await ensureCollection("progress_data");
    var res = await db.collection("progress_data").where({ _openid: openid }).limit(1).get();
    var doc = res.data[0];
    if (doc && doc.globalData && doc.globalData.decoration_type) {
      return { code: 0, hasData: true };
    }
    // 兜底：检查 user_data 是否有未迁移的数据
    var userDataRes = await db.collection("user_data").where({ _openid: openid }).limit(1).get();
    if (userDataRes.data.length > 0) {
      var uDoc = userDataRes.data[0];
      if (uDoc.globalData && uDoc.globalData.decoration_type) {
        return { code: 0, hasData: true };
      }
    }
    return { code: 0, hasData: false };
  } catch (e) {
    return { code: -1, msg: "查询失败", err: e.message };
  }
}

// 重置数据：操作三个新集合 + user_data 残留
async function resetUserData(openid, modules) {
  if (!openid) return { code: -1, msg: "无 openid" };
  if (!modules || !modules.length) return { code: -1, msg: "无 modules" };

  try {
    var results = [];
    for (var i = 0; i < modules.length; i++) {
      var mod = modules[i];
      if (mod === 'progress') {
        // 清 progress_data
        var pRes = await db.collection("progress_data").where({ _openid: openid }).limit(1).get();
        if (pRes.data.length > 0) {
          await db.collection("progress_data").doc(pRes.data[0]._id).update({
            data: { globalData: { currentStageIndex: 0, currentSubIndex: 0 }, typeData: {}, updated_at: db.serverDate() }
          });
        }
        results.push('progress');
      } else if (mod === 'checklist' || mod === 'bookkeeping') {
        // checklist/bookkeeping 已拆分到独立云函数，这里清 budget_data 的对应字段 + user_data 残留
        var types = ['rough', 'second', 'partial', 'luxury'];
        var bRes = await db.collection("budget_data").where({ _openid: openid }).limit(1).get();
        if (bRes.data.length > 0) {
          var bUpdate = { updated_at: db.serverDate() };
          for (var t = 0; t < types.length; t++) {
            if (mod === 'bookkeeping') {
              bUpdate['typeData.' + types[t] + '.bookkeepingSummary'] = _.remove();
              bUpdate['typeData.' + types[t] + '.budgetData'] = _.remove();
            }
          }
          await db.collection("budget_data").doc(bRes.data[0]._id).update({ data: bUpdate });
        }
        // 清 user_data 残留的历史字段
        var uRes = await db.collection("user_data").where({ _openid: openid }).limit(1).get();
        if (uRes.data.length > 0) {
          var uUpdate = { updated_at: db.serverDate() };
          for (var ut = 0; ut < types.length; ut++) {
            if (mod === 'checklist') {
              uUpdate['typeData.' + types[ut] + '.checkResults'] = _.remove();
              uUpdate['typeData.' + types[ut] + '.checklistResults'] = _.remove();
              uUpdate['typeData.' + types[ut] + '.checklistCustom'] = _.remove();
              uUpdate['typeData.' + types[ut] + '.latestReport'] = _.remove();
            } else {
              uUpdate['typeData.' + types[ut] + '.bookkeepingRecords'] = _.remove();
              uUpdate['typeData.' + types[ut] + '.bookkeepingSummary'] = _.remove();
              uUpdate['typeData.' + types[ut] + '.budgetData'] = _.remove();
            }
          }
          await db.collection("user_data").doc(uRes.data[0]._id).update({ data: uUpdate });
        }
        results.push(mod);
      } else if (mod === 'all') {
        // 清所有新集合 + user_data
        var allCollections = ['progress_data', 'budget_data', 'misc_data'];
        for (var ac = 0; ac < allCollections.length; ac++) {
          var aRes = await db.collection(allCollections[ac]).where({ _openid: openid }).limit(1).get();
          if (aRes.data.length > 0) {
            await db.collection(allCollections[ac]).doc(aRes.data[0]._id).update({
              data: { globalData: {}, typeData: {}, globalBusinessData: {}, todoCheckStatus: {}, almanacFamilyMembers: [], updated_at: db.serverDate() }
            });
          }
        }
        // user_data 整体清空
        var uAllRes = await db.collection("user_data").where({ _openid: openid }).limit(1).get();
        if (uAllRes.data.length > 0) {
          await db.collection("user_data").doc(uAllRes.data[0]._id).update({
            data: { globalData: {}, typeData: {}, globalBusinessData: {}, updated_at: db.serverDate() }
          });
        }
        results.push('all');
        break;
      }
    }
    console.log('[resetUserData] 已重置模块:', results, 'for openid:', openid);
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    return { code: -1, msg: "重置失败", err: e.message };
  }
}

// ==================== 工具函数 ====================

function deepMerge(target, source) {
  if (!source) return target || {};
  if (!target) return source;
  var result = {};
  for (var key in target) {
    result[key] = target[key];
  }
  for (var key in source) {
    if (Array.isArray(source[key])) {
      result[key] = mergeArrayById(target[key] || [], source[key]);
    } else if (typeof source[key] === 'object' && source[key] !== null) {
      result[key] = deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

function mergeArrayById(targetArr, sourceArr) {
  if (!targetArr || !targetArr.length) return sourceArr || [];
  if (!sourceArr || !sourceArr.length) return targetArr;
  var merged = [];
  var idMap = {};

  // 判断是否为原始类型数组（字符串/数字/布尔），用值去重
  var isPrimitiveArray = typeof targetArr[0] !== 'object' && targetArr[0] !== null;
  if (isPrimitiveArray) {
    var seen = {};
    for (var i = 0; i < targetArr.length; i++) {
      var val = String(targetArr[i]);
      if (!seen[val]) {
        merged.push(targetArr[i]);
        seen[val] = true;
      }
    }
    for (var j = 0; j < sourceArr.length; j++) {
      var sVal = String(sourceArr[j]);
      if (!seen[sVal]) {
        merged.push(sourceArr[j]);
        seen[sVal] = true;
      }
    }
    return merged;
  }

  // 对象数组：按 _id/id 去重
  for (var i2 = 0; i2 < targetArr.length; i2++) {
    var id = targetArr[i2]._id || targetArr[i2].id || ('__idx_' + i2);
    merged.push(targetArr[i2]);
    idMap[id] = merged.length - 1;
  }
  for (var j2 = 0; j2 < sourceArr.length; j2++) {
    var sid = sourceArr[j2]._id || sourceArr[j2].id;
    if (sid && idMap[sid] !== undefined) {
      merged[idMap[sid]] = deepMerge(merged[idMap[sid]], sourceArr[j2]);
    } else {
      merged.push(sourceArr[j2]);
      if (sid) idMap[sid] = merged.length - 1;
    }
  }
  return merged;
}
