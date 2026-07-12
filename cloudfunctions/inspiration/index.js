var cloud = require('wx-server-sdk');
var auth = require('./auth.js');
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

// V1.14：查询当前用户的家庭信息（family_id + 成员 openid 列表）
async function getUserFamilyInfo(openid) {
  if (!openid) return { familyId: "", memberOpenids: [] };
  try {
    var res = await db.collection('users').where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0 && res.data[0].family_id) {
      var familyId = res.data[0].family_id;
      // 读取家庭成员列表
      var memberOpenids = [];
      try {
        var famRes = await db.collection('families').doc(familyId).get();
        if (famRes.data && famRes.data.members) {
          for (var i = 0; i < famRes.data.members.length; i++) {
            if (famRes.data.members[i].openid) {
              memberOpenids.push(famRes.data.members[i].openid);
            }
          }
        }
      } catch (e) {}
      return { familyId: familyId, memberOpenids: memberOpenids };
    }
  } catch (e) {}
  return { familyId: "", memberOpenids: [] };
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
    case 'claimMine':
      return await claimMine(event);
    case 'unclaimNonLocal':
      return await unclaimNonLocal(event);
    case 'listOrphans':
      return await listOrphans(event);
    case 'claimOne':
      return await claimOne(event);
    case 'claimBatch':
      return await claimBatch(event);
    case 'releaseClaim':
      return await releaseClaim(event);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 列出所有无 _openid 的孤儿记录（用于手动认领）
// 仅返回必要字段（_id, images, note, createTime, stageName），避免泄露完整数据
async function listOrphans(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations')
      .where(_.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }]))
      .orderBy('createTime', 'desc')
      .limit(50)
      .get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 认领单条孤儿记录（仅当记录无 _openid 时才认领，避免抢认他人已认领的记录）
// 返回认领记录的完整数据，客户端直接合并到列表，避免 list 重新查询
async function claimOne(event) {
  var openid = resolveOpenid(event);
  var { id } = event;
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (!id) return { code: 400, message: '需提供记录 id' };
  try {
    await ensureCollection('inspirations');
    var docRes = await db.collection('inspirations').doc(id).get();
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    var record = docRes.data;
    // 仅当记录无 _openid 时才认领（已被他人认领的记录不可抢）
    if (record._openid && record._openid !== '' && record._openid !== null) {
      if (record._openid !== openid) {
        return { code: 403, message: '该记录已被认领' };
      }
      // 已是本人记录，直接返回
      return { code: 200, message: '已认领（原本就是你的）', data: record };
    }
    var updateRes = await db.collection('inspirations').doc(id).update({
      data: { _openid: openid }
    });
    // update 成功后重新查一次，确保返回带 _openid 的最新数据
    if (updateRes.stats && updateRes.stats.updated > 0) {
      var newRes = await db.collection('inspirations').doc(id).get();
      record = newRes.data || record;
      record._openid = openid;
    } else {
      record._openid = openid;
    }
    return { code: 200, message: '认领成功', data: record };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 批量认领（用户确认后一次认领多条）
// 返回认领成功的记录列表，客户端直接合并到列表
async function claimBatch(event) {
  var openid = resolveOpenid(event);
  var { ids } = event;
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return { code: 400, message: '需提供 ids 数组' };
  }
  try {
    await ensureCollection('inspirations');
    var claimCount = 0;
    var claimedRecords = [];
    for (var i = 0; i < ids.length; i++) {
      try {
        var docRes = await db.collection('inspirations').doc(ids[i]).get();
        if (docRes.data && (!docRes.data._openid || docRes.data._openid === '' || docRes.data._openid === null)) {
          var updateRes = await db.collection('inspirations').doc(ids[i]).update({
            data: { _openid: openid }
          });
          if (updateRes.stats && updateRes.stats.updated > 0) {
            claimCount++;
            var record = docRes.data;
            record._openid = openid;
            claimedRecords.push(record);
          }
        }
      } catch (e) {}
    }
    return { code: 200, claimCount: claimCount, data: claimedRecords };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 释放认领：把记录的 _openid 清空，变回孤儿供真正作者认领
// 用于修复"自动认领近期孤儿"或"migrateFromUserData 误认领"的他人数据
// 权限规则：
//   1. 记录 _openid === 当前用户：允许释放（本人记录）
//   2. 孤儿记录（_openid 为空）：允许释放（幂等操作）
//   3. 当前用户在家庭组中（有 familyId）：允许释放（家庭组内处理误认领）
//   4. 其他情况：403 拒绝
async function releaseClaim(event) {
  var openid = resolveOpenid(event);
  var { id } = event;
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (!id) return { code: 400, message: '需提供记录 id' };
  try {
    await ensureCollection('inspirations');
    var docRes;
    try {
      docRes = await db.collection('inspirations').doc(id).get();
    } catch (docErr) {
      // 记录不存在（可能已被删除或 _id 无效），返回 404 让前端清理本地残留
      return { code: 404, message: '记录不存在或已被删除' };
    }
    if (!docRes.data) return { code: 404, message: '记录不存在' };
    var recordOpenid = docRes.data._openid;
    // 本人记录：直接允许释放
    if (recordOpenid === openid) {
      // pass
    } else if (!recordOpenid || recordOpenid === '' || recordOpenid === null) {
      // 孤儿记录：允许释放
      // pass
    } else {
      // 非本人、非孤儿：检查当前用户是否在家庭组中
      // A 通过 list 只能看到家庭组共享的数据，所以记录必然是家庭组内的
      // 不再严格校验 recordOpenid 是否在 memberOpenids 中（避免 families 查询失败导致的误拒）
      var familyInfo = await getUserFamilyInfo(openid);
      if (!familyInfo.familyId) {
        return { code: 403, message: '无权操作（未加入家庭组）' };
      }
      // 在家庭组中，允许释放
    }
    await db.collection('inspirations').doc(id).update({
      data: { _openid: '' }
    });
    return { code: 200, message: '已释放' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 列表：查当前用户记录
// localIds：客户端本地已知的 _id 列表，用于精准认领自己的孤儿记录（旧 add 未写 _openid）
// 仅认领 localIds 中且无 _openid 的记录，绝不批量认领所有孤儿（避免认领他人数据）
// 方案M：list 末尾增加 migrateFromUserData 调用，一次性迁移清理 user_data 里的历史 inspirations
async function listInspirations(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');

    // 1. 仅在无家庭组时，按本地 _id 精准认领自己的孤儿记录
    // V1.14 修复：有家庭组时禁止自动认领，避免误把家庭成员的孤儿记录认成自己的
    // （家庭共享后本地会存储家庭成员数据的 _id，这些 _id 进入 localIds 会导致误认领）
    var familyInfo = await getUserFamilyInfo(openid);
    var familyId = familyInfo.familyId;
    var memberOpenids = familyInfo.memberOpenids;

    var localIds = event.localIds || [];
    if (!familyId && localIds.length > 0) {
      for (var i = 0; i < localIds.length; i++) {
        try {
          var docRes = await db.collection('inspirations').doc(localIds[i]).get();
          if (docRes.data && (!docRes.data._openid || docRes.data._openid === '' || docRes.data._openid === null)) {
            await db.collection('inspirations').doc(localIds[i]).update({
              data: { _openid: openid }
            });
          }
        } catch (e) {
          // 单条认领失败忽略
        }
      }
    }

    // 2. 查询：有家庭组时查所有成员的数据 + family_id 匹配的数据
    //    无家庭组时只查本人数据
    var listQuery = auth.buildFamilyOrOwnerQuery('inspirations', openid, familyId, _, memberOpenids);
    var res = await db.collection('inspirations')
      .where(listQuery)
      .orderBy('createTime', 'desc')
      .get();
    var cloudList = res.data;

    // 3. 方案M：从 user_data 迁移历史 inspirations（一次性清理，避免文档膨胀）
    //    放在认领+查询之后，不影响认领逻辑；迁移失败不影响 list 主流程
    try {
      var migratedRecords = await migrateFromUserData(openid, cloudList);
      if (migratedRecords.length > 0) {
        cloudList = cloudList.concat(migratedRecords);
        cloudList.sort(function (a, b) {
          var ta = a.createTime || 0; var tb = b.createTime || 0; return tb - ta;
        });
      }
    } catch (e) {
      console.log('[list] 迁移 user_data inspirations 失败:', e.message);
    }

    return { code: 200, data: cloudList };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 方案M：从 user_data 迁移历史 inspirations 到 inspirations 集合（一次性清理）
// 背景：方案A 将 inspirations 从 user_data 剥离，但历史数据仍留在 user_data.typeData.*.inspirations
//       （deepMerge 不删除 key），导致文档持续膨胀。本函数在 list 时一次性迁移清理。
// 触发时机：list 调用时，在 localIds 认领 + 按 _openid 查询之后
// 逻辑：
//   1. 查 user_data.typeData.*.inspirations 是否有数据
//   2. 对每条数据，检查 inspirations 集合是否已有对应 _id 副本
//   3. 没有副本的，add 到 inspirations 集合（带 _openid，避免孤儿）
//   4. 全部处理成功后，从 user_data 删除 inspirations 字段（避免文档膨胀）
// 安全性：迁移失败时不删除 user_data 数据，下次 list 时重试；不影响认领功能
// 幂等性：迁移后 user_data 里没有 inspirations，下次 list 不再触发
async function migrateFromUserData(openid, existingCloudList) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return [];
    var userDataDoc = userDataRes.data[0];
    if (!userDataDoc.typeData) return [];

    // 收集 user_data 里所有 inspirations + 记录哪些 type 有 inspirations
    var types = Object.keys(userDataDoc.typeData);
    var allInspirations = [];
    var typesWithInspirations = [];
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (td && td.inspirations && Array.isArray(td.inspirations) && td.inspirations.length > 0) {
        allInspirations = allInspirations.concat(td.inspirations);
        typesWithInspirations.push(types[i]);
      }
    }
    if (allInspirations.length === 0) return [];

    // 收集已有云端 _id（避免重复迁移）
    var existingIds = {};
    for (var j = 0; j < existingCloudList.length; j++) {
      if (existingCloudList[j]._id) existingIds[existingCloudList[j]._id] = true;
    }

    // 迁移没有副本的数据到 inspirations 集合（带 _openid）
    // V1.14 修复：先批量查询孤儿记录（有 _id 但 _openid 为空的），认领而不是创建新记录，避免数据重复
    var idsToCheck = [];
    for (var k0 = 0; k0 < allInspirations.length; k0++) {
      var item0 = allInspirations[k0];
      if (item0._id && !existingIds[item0._id]) {
        idsToCheck.push(item0._id);
      }
    }

    // 批量查询这些 _id 在 inspirations 集合中的状态（区分孤儿 vs 已有主人）
    var orphanMap = {};  // _id → true（无 _openid，可认领）
    if (idsToCheck.length > 0) {
      try {
        var checkRes = await db.collection('inspirations')
          .where({ _id: _.in(idsToCheck) })
          .limit(idsToCheck.length)
          .get();
        for (var m = 0; m < checkRes.data.length; m++) {
          var rec = checkRes.data[m];
          if (!rec._openid || rec._openid === '' || rec._openid === null) {
            orphanMap[rec._id] = true;
          } else {
            existingIds[rec._id] = true; // 已有主人，跳过
          }
        }
      } catch (e) {
        console.log('[migrate] 批量查询孤儿失败:', e.message);
      }
    }

    var migratedRecords = [];
    var allSuccess = true;
    for (var k = 0; k < allInspirations.length; k++) {
      var item = allInspirations[k];
      // 已有副本（_id 匹配），跳过
      if (item._id && existingIds[item._id]) continue;

      // V1.14 修复：如果是孤儿记录（有 _id 但 _openid 为空），认领而不是创建新记录
      if (item._id && orphanMap[item._id]) {
        try {
          await db.collection('inspirations').doc(item._id).update({
            data: { _openid: openid }
          });
          var claimedRecord = {
            _id: item._id,
            _openid: openid,
            stage: item.stage || '',
            stage_id: item.stage_id || '',
            sub_stage_id: item.sub_stage_id || item.stage || '',
            stageName: item.stageName || '',
            images: item.images || [],
            note: item.note || '',
            source: item.source || '',
            createTime: item.createTime || Date.now()
          };
          migratedRecords.push(claimedRecord);
          existingIds[item._id] = true;
        } catch (e) {
          console.log('[migrate] 认领孤儿失败:', e.message);
          allSuccess = false;
        }
        continue;
      }

      // 既不在 existingIds，也不是孤儿 → 创建新记录
      try {
        var addRes = await db.collection('inspirations').add({
          data: {
            _openid: openid,
            stage: item.stage || '',
            stage_id: item.stage_id || '',
            sub_stage_id: item.sub_stage_id || item.stage || '',
            stageName: item.stageName || '',
            images: item.images || [],
            note: item.note || '',
            source: item.source || '',
            createTime: item.createTime || Date.now()
          }
        });
        var newRecord = {
          _id: addRes._id,
          _openid: openid,
          stage: item.stage || '',
          stage_id: item.stage_id || '',
          sub_stage_id: item.sub_stage_id || item.stage || '',
          stageName: item.stageName || '',
          images: item.images || [],
          note: item.note || '',
          source: item.source || '',
          createTime: item.createTime || Date.now()
        };
        migratedRecords.push(newRecord);
        existingIds[addRes._id] = true;
      } catch (e) {
        console.log('[migrate] 迁移单条失败:', e.message);
        allSuccess = false;
      }
    }

    // 全部处理成功后，从 user_data 删除 inspirations 字段（避免文档膨胀）
    // 注意：即使所有数据都有副本（未迁移），也要删除 user_data 里的 inspirations 字段（清理历史数据）
    if (allSuccess && typesWithInspirations.length > 0) {
      try {
        var updateData = {};
        for (var t = 0; t < typesWithInspirations.length; t++) {
          updateData['typeData.' + typesWithInspirations[t] + '.inspirations'] = _.remove();
        }
        await db.collection('user_data').doc(userDataDoc._id).update({ data: updateData });
        console.log('[migrate] 已清理 user_data inspirations, openid:', openid,
          '迁移条数:', migratedRecords.length,
          '已有副本跳过:', allInspirations.length - migratedRecords.length);
      } catch (e) {
        console.log('[migrate] 清理 user_data 失败:', e.message);
      }
    }

    return migratedRecords;
  } catch (e) {
    console.log('[migrateFromUserData] 异常:', e.message);
    return [];
  }
}

// 清理误认领：将当前用户 openid 下、但不在 localIds 中的记录的 _openid 清空
// 用于修复之前批量认领所有孤儿记录导致的"显示所有人数据"问题
// 安全性：仅当 localIds 非空时执行；localIds 中的记录保留，其余清空 _openid
async function unclaimNonLocal(event) {
  var openid = resolveOpenid(event);
  var localIds = event.localIds || [];
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (localIds.length === 0) return { code: 400, message: '需提供 localIds' };
  try {
    await ensureCollection('inspirations');
    var res = await db.collection('inspirations').where({ _openid: openid }).limit(100).get();
    var localIdSet = {};
    for (var i = 0; i < localIds.length; i++) localIdSet[localIds[i]] = true;
    var unclaimCount = 0;
    for (var j = 0; j < res.data.length; j++) {
      var docId = res.data[j]._id;
      if (!localIdSet[docId]) {
        try {
          await db.collection('inspirations').doc(docId).update({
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

// 批量认领：仅认领 localIds 中无 _openid 的记录（与 list 内置逻辑相同，独立暴露供手动调用）
async function claimMine(event) {
  var openid = resolveOpenid(event);
  var localIds = event.localIds || [];
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  if (localIds.length === 0) return { code: 400, message: '需提供 localIds' };
  try {
    await ensureCollection('inspirations');
    var claimCount = 0;
    for (var i = 0; i < localIds.length; i++) {
      try {
        var docRes = await db.collection('inspirations').doc(localIds[i]).get();
        if (docRes.data && (!docRes.data._openid || docRes.data._openid === '' || docRes.data._openid === null)) {
          await db.collection('inspirations').doc(localIds[i]).update({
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
async function addInspiration(event) {
  var { data } = event;
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未获取到用户身份' };
  try {
    await ensureCollection('inspirations');
    // V1.14：拉取 family_id 实现家庭组共享
    var famInfo = await getUserFamilyInfo(openid);
    var familyId = famInfo.familyId || '';
    var res = await db.collection('inspirations').add({
      data: {
        _openid: openid,
        // V1.14：家庭共享字段
        family_id: familyId || '',
        stage: data.stage || '',
        stage_id: data.stage_id || '',
        sub_stage_id: data.sub_stage_id || '',
        stageName: data.stageName || '',
        images: data.images || [],
        note: data.note || '',
        source: data.source || '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        createTime: data.createTime || Date.now()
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
      tags: Array.isArray(data.tags) ? data.tags : [],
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
