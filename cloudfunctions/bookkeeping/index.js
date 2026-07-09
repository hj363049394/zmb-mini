const cloud = require("wx-server-sdk");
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

// 认领孤儿记录：客户端本地已知 _id 列表中的记录若无 openid 则认领为本人
// 参照 inspiration 云函数 listInspirations 的 localIds 逻辑
// 注意：bookkeeping 集合用 openid（无下划线），保持不变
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
      // 本地可能是时间戳数字或字符串，统一转 Date
      var t = new Date(createdAt);
      createdAt = isNaN(t.getTime()) ? db.serverDate() : t;
    } else {
      createdAt = db.serverDate();
    }
    const res = await db.collection("bookkeeping").add({
      data: {
        openid,
        amount: Number(amount),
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

async function listRecords(openid, event) {
  try {
    const { page = 1, page_size = 20, localIds } = event;
    // 先按客户端提供的本地 _id 列表精准认领孤儿记录（旧 add 未写 openid 的情况）
    if (localIds && Array.isArray(localIds) && localIds.length > 0) {
      await claimOrphans(openid, localIds);
    }
    // 方案M：迁移 user_data 里的历史 bookkeepingRecords 到 bookkeeping 集合
    var migrated = await migrateFromUserData(openid, []);
    const skip = (page - 1) * page_size;
    const countRes = await db.collection("bookkeeping").where({ openid }).count();
    const res = await db.collection("bookkeeping").where({ openid }).orderBy("created_at", "desc").skip(skip).limit(page_size).get();
    // 迁移成功的新记录合并到 list 前面（按 created_at desc 已排序）
    var mergedList = migrated.concat(res.data);
    return { code: 0, total: countRes.total + migrated.length, list: mergedList };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
  }
}

// listAll：不分页，返回当前用户全部记录，用于本地缓存同步
// 同样支持 localIds 精准认领孤儿记录
async function listAllRecords(openid, event) {
  try {
    const { localIds } = event || {};
    if (localIds && Array.isArray(localIds) && localIds.length > 0) {
      await claimOrphans(openid, localIds);
    }
    await ensureCollection("bookkeeping");
    // 方案M：迁移 user_data 里的历史 bookkeepingRecords 到 bookkeeping 集合
    var migrated = await migrateFromUserData(openid, []);
    const res = await db.collection("bookkeeping").where({ openid }).orderBy("created_at", "desc").get();
    var mergedList = migrated.concat(res.data);
    return { code: 0, total: mergedList.length, list: mergedList };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
  }
}

// 方案M：一次性迁移清理 user_data 里的历史 bookkeepingRecords
// 参照 inspiration/worker 云函数的 migrateFromUserData 实现
// 注意：bookkeeping 集合用 openid（无下划线），与 user_data 的 _openid 不同
//       查询 user_data 时用 _openid，写入 bookkeeping 集合时用 openid
async function migrateFromUserData(openid, existingCloudList) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return [];
    var userDataDoc = userDataRes.data[0];
    if (!userDataDoc.typeData) return [];

    // 收集 user_data 里所有 bookkeepingRecords + 记录哪些 type 有数据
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

    // 收集已有云端 _id（避免重复迁移）
    var existingIds = {};
    for (var j = 0; j < existingCloudList.length; j++) {
      if (existingCloudList[j]._id) existingIds[existingCloudList[j]._id] = true;
    }

    // 迁移没有副本的数据到 bookkeeping 集合（带 openid）
    var migratedRecords = [];
    var allSuccess = true;
    for (var k = 0; k < allRecords.length; k++) {
      var item = allRecords[k];
      // 已有副本（_id 匹配），跳过
      if (item._id && existingIds[item._id]) continue;

      try {
        // 解析日期：本地存储的 date 可能是字符串 "YYYY-MM-DD" 或 ISO string
        var parsedDate;
        try {
          parsedDate = item.date ? new Date(item.date) : new Date();
        } catch (de) {
          parsedDate = new Date();
        }
        var addRes = await db.collection('bookkeeping').add({
          data: {
            openid: openid,
            amount: Number(item.amount) || 0,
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
          amount: Number(item.amount) || 0,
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

    // 全部处理成功后，从 user_data 删除 bookkeepingRecords + bookkeepingSummary 字段
    if (allSuccess && typesWithRecords.length > 0) {
      try {
        var updateData = {};
        for (var t = 0; t < typesWithRecords.length; t++) {
          updateData['typeData.' + typesWithRecords[t] + '.bookkeepingRecords'] = _.remove();
          updateData['typeData.' + typesWithRecords[t] + '.bookkeepingSummary'] = _.remove();
        }
        await db.collection('user_data').doc(userDataDoc._id).update({ data: updateData });
        console.log('[migrate] 已清理 user_data bookkeepingRecords, openid:', openid,
          '迁移条数:', migratedRecords.length,
          '已有副本跳过:', allRecords.length - migratedRecords.length);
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

async function getSummary(openid) {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const allRes = await db.collection("bookkeeping").where({ openid }).get();
    let today = 0, month = 0, total = 0;
    const by_trade = {};
    for (const record of allRes.data) {
      const amt = record.amount || 0;
      total += amt;
      const recordDate = new Date(record.created_at);
      if (recordDate >= todayStart) today += amt;
      if (recordDate >= monthStart) month += amt;
      if (!by_trade[record.trade]) by_trade[record.trade] = 0;
      by_trade[record.trade] += amt;
    }
    return { code: 0, today, month, total, by_trade };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, today: 0, month: 0, total: 0, by_trade: {} };
    return { code: -1, msg: "汇总失败", err: e };
  }
}

async function resetBookkeepingData(openid) {
  try {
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

async function getDetail(openid, event) {
  try {
    const { recordId } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };
    const res = await db.collection("bookkeeping").doc(recordId).get();
    if (res.data && res.data.openid === openid) {
      return { code: 0, data: res.data };
    }
    return { code: -1, msg: "记录不存在" };
  } catch (e) {
    return { code: -1, msg: "查询失败", err: e };
  }
}

async function updateRecord(openid, event) {
  try {
    const { recordId, amount, category, trade, date, note, stage, stage_id, sub_stage_id, images } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };

    // 验证记录属于当前用户
    const existing = await db.collection("bookkeeping").doc(recordId).get();
    if (!existing.data || existing.data.openid !== openid) {
      return { code: -1, msg: "无权修改" };
    }

    const updateData = {};
    if (amount !== undefined) updateData.amount = Number(amount);
    if (category !== undefined) updateData.category = category;
    if (trade !== undefined) updateData.trade = trade;
    if (date !== undefined) updateData.date = new Date(date);
    if (note !== undefined) updateData.note = note;
    if (stage !== undefined) updateData.stage = stage;
    if (stage_id !== undefined) updateData.stage_id = stage_id;
    if (sub_stage_id !== undefined) updateData.sub_stage_id = sub_stage_id;
    // 修复：images 字段也需要更新（编辑图片后云端 images 不变的问题）
    if (images !== undefined) updateData.images = images;

    await db.collection("bookkeeping").doc(recordId).update({
      data: updateData
    });

    return { code: 0, msg: "修改成功" };
  } catch (e) {
    return { code: -1, msg: "修改失败", err: e };
  }
}

async function deleteRecord(openid, event) {
  try {
    const { recordId } = event;
    if (!recordId) return { code: -1, msg: "缺少recordId" };

    // 验证记录属于当前用户
    const existing = await db.collection("bookkeeping").doc(recordId).get();
    if (!existing.data || existing.data.openid !== openid) {
      return { code: -1, msg: "无权删除" };
    }

    await db.collection("bookkeeping").doc(recordId).remove();
    return { code: 0, msg: "删除成功" };
  } catch (e) {
    return { code: -1, msg: "删除失败", err: e };
  }
}
