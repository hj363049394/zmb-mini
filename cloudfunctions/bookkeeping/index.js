const cloud = require("wx-server-sdk");
const auth = require("./auth.js");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

async function ensureCollection(name) {
  try {
    await db.collection(name).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try { await db.createCollection(name); } catch (c) {}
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

// V1.14 G-3：批量查询家庭组成员的归属人信息（nickName/avatarUrl）
// 返回 { openid: { nickName, avatarUrl } }
async function getFamilyMemberInfo(familyId) {
  var memberMap = {};
  if (!familyId) return memberMap;
  try {
    var famRes = await db.collection("families").doc(familyId).get();
    if (famRes.data && famRes.data.members) {
      for (var i = 0; i < famRes.data.members.length; i++) {
        var m = famRes.data.members[i];
        memberMap[m.openid] = {
          nickName: m.nickName || "",
          avatarUrl: m.avatarUrl || ""
        };
      }
    }
  } catch (e) {}
  return memberMap;
}

// V1.14 修复：分批拉取全部记录（云函数 get() 默认只返回 100 条）
// 解决 listAllRecords/getSummary 超 100 条静默丢失问题
async function fetchAllRecords(query) {
  var allData = [];
  var batchSize = 100;
  var skip = 0;
  while (true) {
    var batch = await db.collection("bookkeeping")
      .where(query)
      .skip(skip)
      .limit(batchSize)
      .get();
    if (!batch.data || batch.data.length === 0) break;
    allData = allData.concat(batch.data);
    if (batch.data.length < batchSize) break;
    skip += batchSize;
    // 安全上限：最多拉 1000 条，防止无限循环
    if (skip >= 1000) break;
  }
  return allData;
}

// 认领孤儿记录：客户端本地已知 _id 列表中的记录若无 openid 则认领为本人
async function claimOrphans(openid, localIds) {
  if (!openid || !localIds || !Array.isArray(localIds) || localIds.length === 0) return;
  for (var i = 0; i < localIds.length; i++) {
    try {
      var docRes = await db.collection("bookkeeping").doc(localIds[i]).get();
      if (docRes.data && (!docRes.data.openid || docRes.data.openid === '' || docRes.data.openid === null)) {
        await db.collection("bookkeeping").doc(localIds[i]).update({
          data: { openid: openid }
        });
      }
    } catch (e) {
      // 单条认领失败忽略
    }
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.type) {
    case "add":
      return await addRecord(openid, event);
    case "list":
      return await listRecords(openid, event);
    case "listAll":
      return await listAllRecords(openid, event);
    case "summary":
      return await getSummary(openid);
    case "detail":
      return await getDetail(openid, event);
    case "update":
      return await updateRecord(openid, event);
    case "delete":
      return await deleteRecord(openid, event);
    case "resetData":
      return await resetBookkeepingData(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function addRecord(openid, event) {
  try {
    await ensureCollection("bookkeeping");
    const { amount, category, trade, date, note, stage, stage_id, sub_stage_id, images, sfItemId } = event;
    // created_at：批量同步历史记录时保留本地原始创建时间，新建时用服务器时间
    var createdAt = event.created_at;
    if (createdAt) {
      var t = new Date(createdAt);
      createdAt = isNaN(t.getTime()) ? db.serverDate() : t;
    } else {
      createdAt = db.serverDate();
    }

    // V1.14：拉取 family_id（若有家庭组则记账写入 family_id 实现共享）
    var familyId = await getUserFamilyId(openid);

    const res = await db.collection("bookkeeping").add({
      data: {
        openid,
        // V1.14：家庭共享字段
        family_id: familyId || "",
        amount: Math.round(Number(amount) * 100) / 100,
        category,
        trade,
        date: new Date(date),
        note: note || "",
        stage: stage || "",
        stage_id: stage_id || "",
        sub_stage_id: sub_stage_id || "",
        images: images || [],
        sfItemId: sfItemId || "",
        brand: "",
        unit_price: 0,
        unit: "",
        created_at: createdAt,
      },
    });
    return { code: 0, msg: "保存成功", record_id: res._id };
  } catch (e) {
    return { code: -1, msg: "保存失败", err: e };
  }
}

// V1.14：list 接入家庭组共享 - OR 查询本人+家庭组成员的记账
// G-3：联表查询归属人信息（owner_name/owner_avatar）
async function listRecords(openid, event) {
  try {
    const { page = 1, page_size = 20, localIds } = event;
    // 先按客户端提供的本地 _id 列表精准认领孤儿记录
    if (localIds && Array.isArray(localIds) && localIds.length > 0) {
      await claimOrphans(openid, localIds);
    }
    // 方案M：迁移 user_data 里的历史 bookkeepingRecords 到 bookkeeping 集合
    var migrated = await migrateFromUserData(openid, []);

    // V1.14：构造家庭组 OR 查询
    var familyId = await getUserFamilyId(openid);
    var query;
    if (familyId) {
      query = auth.buildFamilyOrOwnerQuery("bookkeeping", openid, familyId, _);
    } else {
      query = { openid: openid };
    }

    const skip = (page - 1) * page_size;
    const countRes = await db.collection("bookkeeping").where(query).count();
    const res = await db.collection("bookkeeping").where(query).orderBy("created_at", "desc").skip(skip).limit(page_size).get();
    // 迁移成功的新记录合并到 list 前面
    var mergedList = migrated.concat(res.data);

    // V1.14 G-3：填充归属人信息（owner_name/owner_avatar）
    if (familyId) {
      var memberMap = await getFamilyMemberInfo(familyId);
      for (var i = 0; i < mergedList.length; i++) {
        var ownerOpenid = mergedList[i].openid;
        if (memberMap[ownerOpenid]) {
          mergedList[i].owner_name = memberMap[ownerOpenid].nickName;
          mergedList[i].owner_avatar = memberMap[ownerOpenid].avatarUrl;
          mergedList[i].is_self = (ownerOpenid === openid);
        }
      }
    }

    return { code: 0, total: countRes.total + migrated.length, list: mergedList };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
  }
}

// listAll：不分页，返回当前用户全部记录，用于本地缓存同步
// V1.14：接入家庭组共享 + G-3 联表归属人
async function listAllRecords(openid, event) {
  try {
    const { localIds } = event || {};
    if (localIds && Array.isArray(localIds) && localIds.length > 0) {
      await claimOrphans(openid, localIds);
    }
    await ensureCollection("bookkeeping");
    // 方案M：迁移 user_data 里的历史 bookkeepingRecords 到 bookkeeping 集合
    var migrated = await migrateFromUserData(openid, []);

    // V1.14：构造家庭组 OR 查询
    var familyId = await getUserFamilyId(openid);
    var query;
    if (familyId) {
      query = auth.buildFamilyOrOwnerQuery("bookkeeping", openid, familyId, _);
    } else {
      query = { openid: openid };
    }

    const res = await fetchAllRecords(query);
    var mergedList = migrated.concat(res);

    // V1.14 G-3：填充归属人信息
    if (familyId) {
      var memberMap = await getFamilyMemberInfo(familyId);
      for (var i = 0; i < mergedList.length; i++) {
        var ownerOpenid = mergedList[i].openid;
        if (memberMap[ownerOpenid]) {
          mergedList[i].owner_name = memberMap[ownerOpenid].nickName;
          mergedList[i].owner_avatar = memberMap[ownerOpenid].avatarUrl;
          mergedList[i].is_self = (ownerOpenid === openid);
        } else {
          // V1.14 修复：非当前成员记录补 fallback，避免前端 undefined
          mergedList[i].is_self = (ownerOpenid === openid);
          if (!mergedList[i].owner_name) mergedList[i].owner_name = "";
        }
      }
    }

    return { code: 0, total: mergedList.length, list: mergedList };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
  }
}

// 方案M：一次性迁移清理 user_data 里的历史 bookkeepingRecords
async function migrateFromUserData(openid, existingCloudList) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return [];
    var userDataDoc = userDataRes.data[0];
    if (!userDataDoc.typeData) return [];

    var types = Object.keys(userDataDoc.typeData);
    var allRecords = [];
    var typesWithRecords = [];
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (td && td.bookkeepingRecords && Array.isArray(td.bookkeepingRecords) && td.bookkeepingRecords.length > 0) {
        for (var r = 0; r < td.bookkeepingRecords.length; r++) {
          var recordItem = Object.assign({}, td.bookkeepingRecords[r]);
          recordItem._decorationType = types[i];
          allRecords.push(recordItem);
        }
        typesWithRecords.push(types[i]);
      }
    }
    if (allRecords.length === 0) return [];

    var existingIds = {};
    for (var j = 0; j < existingCloudList.length; j++) {
      if (existingCloudList[j]._id) existingIds[existingCloudList[j]._id] = true;
    }

    // V1.14：迁移时也带上 family_id
    var familyId = await getUserFamilyId(openid);

    var migratedRecords = [];
    var allSuccess = true;
    for (var k = 0; k < allRecords.length; k++) {
      var item = allRecords[k];
      if (item._id && existingIds[item._id]) continue;

      try {
        var parsedDate;
        try {
          parsedDate = item.date ? new Date(item.date) : new Date();
        } catch (de) {
          parsedDate = new Date();
        }
        var addRes = await db.collection('bookkeeping').add({
          data: {
            openid: openid,
            family_id: familyId || "",
            amount: Math.round((Number(item.amount) || 0) * 100) / 100,
            category: item.category || '',
            trade: item.trade || '',
            date: parsedDate,
            note: item.note || '',
            stage: item.stage || '',
            stage_id: item.stage_id || '',
            sub_stage_id: item.sub_stage_id || '',
            images: item.images || [],
            sfItemId: item.sfItemId || '',
            brand: '',
            unit_price: 0,
            unit: '',
            created_at: item.created_at || db.serverDate()
          }
        });
        var newRecord = {
          _id: addRes._id,
          openid: openid,
          family_id: familyId || "",
          amount: Math.round((Number(item.amount) || 0) * 100) / 100,
          category: item.category || '',
          trade: item.trade || '',
          date: parsedDate,
          note: item.note || '',
          stage: item.stage || '',
          stage_id: item.stage_id || '',
          sub_stage_id: item.sub_stage_id || '',
          images: item.images || [],
          sfItemId: item.sfItemId || '',
          created_at: item.created_at || new Date().toISOString()
        };
        migratedRecords.push(newRecord);
        existingIds[addRes._id] = true;
      } catch (e) {
        console.log('[migrate] 迁移单条失败:', e.message);
        allSuccess = false;
      }
    }

    if (allSuccess && typesWithRecords.length > 0) {
      try {
        var updateData = {};
        for (var t = 0; t < typesWithRecords.length; t++) {
          updateData['typeData.' + typesWithRecords[t] + '.bookkeepingRecords'] = _.remove();
          updateData['typeData.' + typesWithRecords[t] + '.bookkeepingSummary'] = _.remove();
        }
        await db.collection('user_data').doc(userDataDoc._id).update({ data: updateData });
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

// V1.14：summary 接入家庭组共享 - 统计家庭组所有成员的记账
async function getSummary(openid) {
  try {
    var familyId = await getUserFamilyId(openid);
    var query;
    if (familyId) {
      query = auth.buildFamilyOrOwnerQuery("bookkeeping", openid, familyId, _);
    } else {
      query = { openid: openid };
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    // V1.14 修复：用 fetchAllRecords 分批拉取，避免超 100 条静默丢失
    const allData = await fetchAllRecords(query);
    let today = 0, month = 0, total = 0;
    const by_trade = {};
    for (const record of allData) {
      const amt = record.amount || 0;
      total += amt;
      const recordDate = new Date(record.created_at);
      if (recordDate >= todayStart) today += amt;
      if (recordDate >= monthStart) month += amt;
      if (!by_trade[record.trade]) by_trade[record.trade] = 0;
      by_trade[record.trade] += amt;
    }
    // V1.14：累加后统一截断到小数点后2位，避免浮点数精度问题
    total = Math.round(total * 100) / 100;
    today = Math.round(today * 100) / 100;
    month = Math.round(month * 100) / 100;
    Object.keys(by_trade).forEach(function (k) {
      by_trade[k] = Math.round(by_trade[k] * 100) / 100;
    });
    return { code: 0, today, month, total, by_trade };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, today: 0, month: 0, total: 0, by_trade: {} };
    return { code: -1, msg: "汇总失败", err: e };
  }
}

async function resetBookkeepingData(openid) {
  try {
    // V1.14：仅重置本人记账（家庭组其他成员的不动）
    const res = await db.collection("bookkeeping").where({ openid }).get();
    for (let i = 0; i < res.data.length; i++) {
      await db.collection("bookkeeping").doc(res.data[i]._id).remove();
    }
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, msg: "无数据" };
    return { code: -1, msg: "重置失败", err: e };
  }
}

// V1.14：detail 接入家庭组权限校验
async function getDetail(openid, event) {
  try {
    const { recordId } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };
    const res = await db.collection("bookkeeping").doc(recordId).get();
    var familyId = await getUserFamilyId(openid);
    var perm = auth.checkPermission(res.data, openid, familyId);
    if (perm.allowed) {
      return { code: 0, data: res.data };
    }
    return { code: -1, msg: "无权查看" };
  } catch (e) {
    return { code: -1, msg: "查询失败", err: e };
  }
}

// V1.14：update 接入家庭组权限校验
async function updateRecord(openid, event) {
  try {
    const { recordId, amount, category, trade, date, note, stage, stage_id, sub_stage_id, images } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };

    // V1.14：权限校验 - 本人 OR 家庭组成员可修改
    const existing = await db.collection("bookkeeping").doc(recordId).get();
    var familyId = await getUserFamilyId(openid);
    var perm = auth.checkPermission(existing.data, openid, familyId);
    if (!perm.allowed) {
      return { code: -1, msg: "无权修改" };
    }

    const updateData = {};
    if (amount !== undefined) updateData.amount = Math.round(Number(amount) * 100) / 100;
    if (category !== undefined) updateData.category = category;
    if (trade !== undefined) updateData.trade = trade;
    if (date !== undefined) updateData.date = new Date(date);
    if (note !== undefined) updateData.note = note;
    if (stage !== undefined) updateData.stage = stage;
    if (stage_id !== undefined) updateData.stage_id = stage_id;
    if (sub_stage_id !== undefined) updateData.sub_stage_id = sub_stage_id;
    if (images !== undefined) updateData.images = images;

    await db.collection("bookkeeping").doc(recordId).update({
      data: updateData
    });

    return { code: 0, msg: "修改成功" };
  } catch (e) {
    return { code: -1, msg: "修改失败", err: e };
  }
}

// V1.14：delete 接入家庭组权限校验
async function deleteRecord(openid, event) {
  try {
    const { recordId } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };

    // V1.14：权限校验 - 本人 OR 家庭组成员可删除
    const existing = await db.collection("bookkeeping").doc(recordId).get();
    var familyId = await getUserFamilyId(openid);
    var perm = auth.checkPermission(existing.data, openid, familyId);
    if (!perm.allowed) {
      return { code: -1, msg: "无权删除" };
    }

    await db.collection("bookkeeping").doc(recordId).remove();
    return { code: 0, msg: "删除成功" };
  } catch (e) {
    return { code: -1, msg: "删除失败", err: e };
  }
}
