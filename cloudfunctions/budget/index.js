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

// 查询当前用户的 family_id（从 users 集合）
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

// V1.14 修复：分批拉取全部记账记录（云函数 get() 默认只返回 100 条）
async function fetchAllBookkeeping(query) {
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
    if (skip >= 1000) break;
  }
  return allData;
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

    // V1.14：拉取用户 family_id（若有家庭组则预算写入 family_id 实现共享）
    var familyId = await getUserFamilyId(openid);

    const res = await db.collection("budgets").where({ openid }).get();

    if (res.data.length === 0) {
      await db.collection("budgets").add({
        data: {
          openid,
          // V1.14：家庭共享字段（有 family_id 则家庭组共享此预算）
          family_id: familyId || "",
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
          // V1.14：同步更新 family_id（用户可能刚加入家庭组）
          family_id: familyId || "",
          stage_budgets,
          stage_display: stage_display || {},
          total_budget: Number(total_budget),
          updated_at: db.serverDate(),
        },
      });
    }

    // V1.14 修复 Bug：users 集合用 _openid（带下划线），原代码 openid 查询永远匹配不到
    try {
      await db.collection("users").where({ _openid: openid }).update({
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

// 返回当前用户的原始预算数据（用于多端同步兜底）
// V1.14：家庭组共享 - 优先查 family_id 匹配的预算（户主的），fallback 到本人 openid
async function getBudget(openid) {
  try {
    var familyId = await getUserFamilyId(openid);

    // 优先查家庭组共享预算
    if (familyId) {
      var familyRes = await db.collection("budgets").where({ family_id: familyId }).orderBy("updated_at", "desc").limit(1).get();
      if (familyRes.data.length > 0) {
        var familyBudget = familyRes.data[0];
        return {
          code: 0,
          total_budget: familyBudget.total_budget || 0,
          stage_budgets: familyBudget.stage_budgets || {},
          stage_display: familyBudget.stage_display || {},
          family_shared: true
        };
      }
    }

    // fallback：本人预算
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

// V1.14：家庭组共享 - 预算对比也优先用家庭组共享预算 + 家庭组所有成员的记账
async function getComparison(openid) {
  try {
    var familyId = await getUserFamilyId(openid);

    // 拉取预算：优先家庭组共享预算，fallback 本人预算
    var budget = null;
    if (familyId) {
      var familyBudgetRes = await db.collection("budgets").where({ family_id: familyId }).orderBy("updated_at", "desc").limit(1).get();
      if (familyBudgetRes.data.length > 0) {
        budget = familyBudgetRes.data[0];
      }
    }
    if (!budget) {
      const budgetRes = await db.collection("budgets").where({ openid }).get();
      if (budgetRes.data.length > 0) {
        budget = budgetRes.data[0];
      }
    }

    if (!budget) {
      return { code: 0, total_budget: 0, total_spent: 0, trades: [] };
    }

    const stage_budgets = budget.stage_budgets || {};
    const stage_display = budget.stage_display || {};

    // 拉取记账数据：家庭组共享所有成员的记账，fallback 仅本人
    let bookkeepingData = [];
    try {
      var bkQuery;
      if (familyId) {
        // V1.14：OR 查询 - 本人 OR 家庭组成员的记账
        bkQuery = auth.buildFamilyOrOwnerQuery("bookkeeping", openid, familyId, _);
      } else {
        bkQuery = { openid: openid };
      }
      const bookkeepingRes = await fetchAllBookkeeping(bkQuery);
      bookkeepingData = bookkeepingRes;
    } catch (e) {
      if (e.errCode !== -502005) throw e;
    }

    // 双 keyed 聚合：spentById 按 stage_id+sub_stage_id，spentByName 按 stage_name+sub_name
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
    // V1.14：累加后截断到小数点后2位，避免浮点数精度问题
    total_spent = Math.round(total_spent * 100) / 100;
    Object.keys(spentById).forEach(function (k) {
      spentById[k] = Math.round(spentById[k] * 100) / 100;
    });
    Object.keys(spentByName).forEach(function (k) {
      spentByName[k] = Math.round(spentByName[k] * 100) / 100;
    });

    const trades = [];
    for (const [stageId, subs] of Object.entries(stage_budgets)) {
      const display = stage_display[stageId] || { name: stageId, subs: {} };
      const stageName = display.name || stageId;
      for (const [subStageId, budgetVal] of Object.entries(subs)) {
        const subName = (display.subs && display.subs[subStageId]) || subStageId;
        const idKey = stageId + '|' + subStageId;
        const nameKey = stageName + ' - ' + subName;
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
    // V1.14 修复 Bug：users 集合用 _openid（带下划线）
    try {
      await db.collection("users").where({ _openid: openid }).update({
        data: { total_budget: 0, updated_at: db.serverDate() },
      });
    } catch (u) {}
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, msg: "无数据" };
    return { code: -1, msg: "重置失败", err: e };
  }
}
