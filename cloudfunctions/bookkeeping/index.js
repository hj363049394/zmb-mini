const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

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
        created_at: db.serverDate(),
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
    const skip = (page - 1) * page_size;
    const countRes = await db.collection("bookkeeping").where({ openid }).count();
    const res = await db.collection("bookkeeping").where({ openid }).orderBy("created_at", "desc").skip(skip).limit(page_size).get();
    return { code: 0, total: countRes.total, list: res.data };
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
    const res = await db.collection("bookkeeping").where({ openid }).orderBy("created_at", "desc").get();
    return { code: 0, total: res.data.length, list: res.data };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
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
