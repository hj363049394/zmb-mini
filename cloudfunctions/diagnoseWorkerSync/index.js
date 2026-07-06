var cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

// 诊断工人数据同步问题
// 调用方式：wx.cloud.callFunction({ name: "diagnoseWorkerSync", data: { openid: "你的openid" } })
exports.main = async (event, context) => {
  // 优先用 event.openid，否则从上下文取
  var openid = event.openid || "";
  if (!openid) {
    try {
      var ctx = cloud.getWXContext();
      openid = ctx.OPENID || "";
    } catch (e) {}
  }

  if (!openid) return { code: -1, msg: "无 openid，请传入 event.openid" };

  var result = { openid: openid, checks: {} };

  // ===== 1. 查 user_data 文档 =====
  try {
    var udRes = await db.collection("user_data").where({ _openid: openid }).get();
    result.checks.user_data = {
      total: udRes.data.length,
      docs: udRes.data.map(function (d) {
        var td = d.typeData || {};
        var workerInfo = {};
        var types = ["rough", "second", "partial", "luxury"];
        for (var i = 0; i < types.length; i++) {
          var t = types[i];
          if (td[t] && td[t].workers) {
            var w = td[t].workers;
            workerInfo[t] = Array.isArray(w) ? w.length : (typeof w === "string" ? w.substring(0, 100) : "non-array");
          }
        }
        return {
          _id: d._id,
          _openid: d._openid,
          hasTypeData: !!d.typeData,
          typeDataKeys: d.typeData ? Object.keys(d.typeData) : [],
          workerCountByType: workerInfo,
          updated_at: d.updated_at,
          created_at: d.created_at
        };
      })
    };
  } catch (e) {
    result.checks.user_data = { error: e.message };
  }

  // ===== 2. 查 workers 集合（确认是否存在）=====
  try {
    var wRes = await db.collection("workers").where({ _openid: openid }).get();
    result.checks.workers_collection = {
      exists: true,
      count: wRes.data.length,
      msg: "workers 集合存在且有数据"
    };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("not exist") > -1)) {
      result.checks.workers_collection = {
        exists: false,
        count: 0,
        msg: "workers 集合不存在（确认 worker 云函数 add 从未成功）"
      };
    } else {
      result.checks.workers_collection = { error: e.message };
    }
  }

  // ===== 3. 统计该用户的所有 user_data 文档（含孤儿）=====
  try {
    // 按 _openid 查（正常文档）
    var withOid = await db.collection("user_data").where({ _openid: openid }).count();
    result.checks.doc_count = {
      with_openid: withOid.total,
      msg: withOid.total > 0 ? "该用户有带 _openid 的 user_data 文档" : "该用户没有带 _openid 的 user_data 文档（全是孤儿）"
    };
  } catch (e) {
    result.checks.doc_count = { error: e.message };
  }

  // ===== 4. 诊断结论 =====
  var conclusion = [];
  if (result.checks.user_data && result.checks.user_data.docs) {
    var docs = result.checks.user_data.docs;
    if (docs.length === 0) {
      conclusion.push("该用户在 user_data 集合无带 _openid 文档 → pushAll 从未成功执行过");
    } else {
      conclusion.push("该用户有 " + docs.length + " 条带 _openid 的 user_data 文档");
      var hasWorkers = false;
      for (var i = 0; i < docs.length; i++) {
        var wInfo = docs[i].workerCountByType;
        for (var t in wInfo) {
          if (wInfo[t] > 0) {
            hasWorkers = true;
            conclusion.push("文档 " + docs[i]._id + " 的 typeData." + t + ".workers 有 " + wInfo[t] + " 条工人数据");
          }
        }
      }
      if (!hasWorkers) {
        conclusion.push("user_data 文档中没有任何工人数据 → 工人从未被 pushAllToCloud 推上去");
      }
    }
  }

  if (result.checks.workers_collection && result.checks.workers_collection.exists === false) {
    conclusion.push("workers 集合不存在 → worker 云函数 add 从未成功执行");
  }

  result.conclusion = conclusion;

  return result;
};
