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
    case "get":
      return await getBudget(openid);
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
    const { stage_budgets, stage_display, total_budget } = event;
    const res = await db.collection("budgets").where({ openid }).get();

    if (res.data.length === 0) {
      await db.collection("budgets").add({
        data: {
          openid,
          stage_budgets,
          stage_display: stage_display || {},
          total_budget: Number(total_budget),
          created_at: db.serverDate(),
          updated_at: db.serverDate(),
        },
      });
    } else {
      await db.collection("budgets").where({ openid }).update({
        data: {
          stage_budgets,
          stage_display: stage_display || {},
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

// 返回当前用户的原始预算数据（用于多端同步兜底：当 budget_data 集合为空时，
// 客户端可从此处拉取并还原为本地 budgetData 结构写回 storage）
async function getBudget(openid) {
  try {
    const budgetRes = await db.collection("budgets").where({ openid }).get();
    if (budgetRes.data.length === 0) {
      return { code: 0, total_budget: 0, stage_budgets: {}, stage_display: {} };
    }
    const budget = budgetRes.data[0];
    return {
      code: 0,
      total_budget: budget.total_budget || 0,
      stage_budgets: budget.stage_budgets || {},
      stage_display: budget.stage_display || {}
    };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, total_budget: 0, stage_budgets: {}, stage_display: {} };
    return { code: -1, msg: "获取预算失败", err: e };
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
    const stage_display = budget.stage_display || {};

    let bookkeepingData = [];
    try {
      const bookkeepingRes = await db.collection("bookkeeping").where({ openid }).get();
      bookkeepingData = bookkeepingRes.data;
    } catch (e) {
      if (e.errCode !== -502005) throw e;
    }

    // 双 keyed 聚合：spentById 按 stage_id+sub_stage_id，spentByName 按 stage_name+sub_name（fallback 旧记录）
    const spentById = {};
    const spentByName = {};
    let total_spent = 0;
    for (const record of bookkeepingData) {
      const amt = record.amount || 0;
      total_spent += amt;
      const stageId = record.stage_id || '';
      const subStageId = record.sub_stage_id || '';
      const stageName = record.stage || '';
      const catName = record.category || '';
      if (stageId) {
        const idKey = stageId + '|' + (subStageId || '_unknown');
        if (!spentById[idKey]) spentById[idKey] = 0;
        spentById[idKey] += amt;
      }
      if (stageName) {
        const nameKey = stageName + ' - ' + (catName || '其他');
        if (!spentByName[nameKey]) spentByName[nameKey] = 0;
        spentByName[nameKey] += amt;
      }
    }

    const trades = [];
    for (const [stageId, subs] of Object.entries(stage_budgets)) {
      const display = stage_display[stageId] || { name: stageId, subs: {} };
      const stageName = display.name || stageId;
      for (const [subStageId, budgetVal] of Object.entries(subs)) {
        const subName = (display.subs && display.subs[subStageId]) || subStageId;
        const idKey = stageId + '|' + subStageId;
        const nameKey = stageName + ' - ' + subName;
        // 优先按 id 匹配（新记录）；为 0 时 fallback 到 name 匹配（旧记录无 stage_id）
        let spent = spentById[idKey] || 0;
        if (spent === 0) {
          spent = spentByName[nameKey] || 0;
        }
        const percentage = budgetVal > 0 ? Math.round((spent / budgetVal) * 100) : 0;
        let status = "green";
        if (percentage >= 100) status = "red";
        else if (percentage >= 80) status = "yellow";
        trades.push({ trade: stageName + ' - ' + subName, budget: budgetVal, spent, percentage, status });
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
