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

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.type) {
    case "add":
      return await addRecord(openid, event);
    case "list":
      return await listRecords(openid, event);
    case "summary":
      return await getSummary(openid);
    case "resetData":
      return await resetBookkeepingData(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function addRecord(openid, event) {
  try {
    await ensureCollection("bookkeeping");
    const { amount, category, trade, date, note } = event;
    const res = await db.collection("bookkeeping").add({
      data: {
        openid,
        amount: Number(amount),
        category,
        trade,
        date: new Date(date),
        note: note || "",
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
    const { page = 1, page_size = 20 } = event;
    const skip = (page - 1) * page_size;
    const countRes = await db.collection("bookkeeping").where({ openid }).count();
    const res = await db.collection("bookkeeping").where({ openid }).orderBy("created_at", "desc").skip(skip).limit(page_size).get();
    return { code: 0, total: countRes.total, list: res.data };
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
