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
    case "set":
      return await setBudget(openid, event);
    case "getComparison":
      return await getComparison(openid);
    case "resetData":
      return await resetBudgetData(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function setBudget(openid, event) {
  try {
    await ensureCollection("budgets");
    await ensureCollection("users");
    const { stage_budgets, total_budget } = event;
    const res = await db.collection("budgets").where({ openid }).get();

    if (res.data.length === 0) {
      await db.collection("budgets").add({
        data: {
          openid,
          stage_budgets,
          total_budget: Number(total_budget),
          created_at: db.serverDate(),
          updated_at: db.serverDate(),
        },
      });
    } else {
      await db.collection("budgets").where({ openid }).update({
        data: {
          stage_budgets,
          total_budget: Number(total_budget),
          updated_at: db.serverDate(),
        },
      });
    }

    try {
      await db.collection("users").where({ openid }).update({
        data: {
          total_budget: Number(total_budget),
          updated_at: db.serverDate(),
        },
      });
    } catch (u) {}

    return { code: 0, msg: "保存成功" };
  } catch (e) {
    return { code: -1, msg: "保存失败", err: e };
  }
}

async function getComparison(openid) {
  try {
    const budgetRes = await db.collection("budgets").where({ openid }).get();
    if (budgetRes.data.length === 0) {
      return { code: 0, total_budget: 0, total_spent: 0, trades: [] };
    }

    const budget = budgetRes.data[0];
    const stage_budgets = budget.stage_budgets || {};

    let bookkeepingData = [];
    try {
      const bookkeepingRes = await db.collection("bookkeeping").where({ openid }).get();
      bookkeepingData = bookkeepingRes.data;
    } catch (e) {
      if (e.errCode !== -502005) throw e;
    }

    // Aggregate spent by stage + category
    const spentMap = {};
    let total_spent = 0;
    for (const record of bookkeepingData) {
      const stage = record.stage || '其他';
      const cat = record.category || '其他';
      const key = stage + ' - ' + cat;
      if (!spentMap[key]) spentMap[key] = 0;
      spentMap[key] += record.amount || 0;
      total_spent += record.amount || 0;
    }

    const trades = [];
    for (const [stageName, subs] of Object.entries(stage_budgets)) {
      for (const [subName, budgetVal] of Object.entries(subs)) {
        const key = stageName + ' - ' + subName;
        const spent = spentMap[key] || 0;
        const percentage = budgetVal > 0 ? Math.round((spent / budgetVal) * 100) : 0;
        let status = "green";
        if (percentage >= 100) status = "red";
        else if (percentage >= 80) status = "yellow";
        trades.push({ trade: key, budget: budgetVal, spent, percentage, status });
      }
    }

    return { code: 0, total_budget: budget.total_budget, total_spent, trades };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total_budget: 0, total_spent: 0, trades: [] };
    return { code: -1, msg: "获取对比失败", err: e };
  }
}

async function resetBudgetData(openid) {
  try {
    const res = await db.collection("budgets").where({ openid }).get();
    for (let i = 0; i < res.data.length; i++) {
      await db.collection("budgets").doc(res.data[i]._id).remove();
    }
    try {
      await db.collection("users").where({ openid }).update({
        data: { total_budget: 0, updated_at: db.serverDate() },
      });
    } catch (u) {}
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, msg: "无数据" };
    return { code: -1, msg: "重置失败", err: e };
  }
}
