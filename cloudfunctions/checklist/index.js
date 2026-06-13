const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.type) {
    case "getList":
      return await getList(event);
    case "saveResult":
      return await saveResult(openid, event);
    case "generateReport":
      return await generateReport(openid, event);
    case "getReport":
      return await getReport(openid, event);
    case "resetData":
      return await resetData(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function getList(event) {
  return { code: 0, trade: event.trade };
}

async function saveResult(openid, event) {
  try {
    const { trade, checked_ids, unchecked_ids, uncertain_ids } = event;
    const existing = await db.collection("checklist_results")
      .where({ openid, trade })
      .get();
    const data = {
      openid,
      trade,
      checked_ids: checked_ids || [],
      unchecked_ids: unchecked_ids || [],
      uncertain_ids: uncertain_ids || [],
      updated_at: db.serverDate(),
    };
    if (existing.data.length > 0) {
      await db.collection("checklist_results")
        .doc(existing.data[0]._id)
        .update({ data });
    } else {
      data.created_at = db.serverDate();
      await db.collection("checklist_results").add({ data });
    }
    return { code: 0, msg: "保存成功" };
  } catch (e) {
    return { code: -1, msg: "保存失败", err: e };
  }
}

async function resetData(openid) {
  try {
    const res = await db.collection("checklist_results").where({ openid }).get();
    for (let i = 0; i < res.data.length; i++) {
      await db.collection("checklist_results").doc(res.data[i]._id).remove();
    }
    return { code: 0, msg: "重置成功" };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, msg: "无数据" };
    return { code: -1, msg: "重置失败", err: e };
  }
}

async function generateReport(openid, event) {
  try {
    const { trade, check_mode, summary, problem_items, items_snapshot } = event;
    const reportData = {
      openid,
      trade,
      check_mode,
      report_date: new Date().toISOString().slice(0, 10),
      summary: summary || { passed: 0, problem: 0, uncertain: 0, total: 0, pass_rate: 0 },
      problem_items: problem_items || [],
      ai_analysis: null,
      poster_fileid: null,
      created_at: db.serverDate(),
      updated_at: db.serverDate()
    };

    const res = await db.collection("inspection_reports").add({ data: reportData });
    return { code: 0, msg: "报告生成成功", report_id: res._id };
  } catch (e) {
    return { code: -1, msg: "报告生成失败", err: e };
  }
}

async function getReport(openid, event) {
  try {
    const { trade } = event;
    const res = await db.collection("inspection_reports")
      .where({ openid, trade })
      .orderBy("created_at", "desc")
      .limit(1)
      .get();

    if (res.data && res.data.length > 0) {
      return { code: 0, data: res.data[0] };
    } else {
      return { code: -1, msg: "暂无验收报告" };
    }
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: "暂无验收报告" };
    return { code: -1, msg: "获取报告失败", err: e };
  }
}
