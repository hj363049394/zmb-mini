const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 清理 user_data 集合中无 _openid 的历史孤儿数据（备用脚本）
 *
 * 背景：
 *   历史版本云函数 add 时未手动写 _openid（admin 身份不自动注入），
 *   导致 user_data 集合积累了约 10w 条无 _openid 的孤儿文档。
 *   方案N 后 user_data 不再被正常读写，这些孤儿文档变成"冷数据"，
 *   不影响功能，但占用存储。本脚本用于批量清理。
 *
 * 安全机制：
 *   1. 只删除 _openid 字段不存在 或 _openid 为空字符串 的文档
 *   2. 不会删除任何有 _openid 的文档（即所有活跃用户数据）
 *   3. 分批删除（每批 100 条），避免单次操作超时
 *   4. 先 scan 统计，确认数量后再 clean 执行
 *
 * 使用方式：
 *   1. 部署云函数后，在云开发控制台手动调用
 *   2. 先调用 action: "scan" 统计孤儿数量
 *   3. 确认数量合理后，调用 action: "clean" 执行清理
 *   4. 可重复调用 clean，直到返回 remaining: 0
 *
 * action 说明：
 *   - "scan"：扫描统计无 _openid 的文档数量（不删除）
 *   - "clean"：批量删除无 _openid 的文档（每批 100 条，单次最多删 1000 条）
 *   - "cleanAll"：循环清理直到全部删除（注意可能超时，建议分批 clean）
 *
 * 返回值：
 *   - scan：{ code: 0, total: N } —— 孤儿文档总数
 *   - clean：{ code: 0, deleted: N, remaining: M } —— 本次删除数 + 剩余数
 *   - cleanAll：{ code: 0, totalDeleted: N, remaining: 0 } —— 累计删除数
 */

exports.main = async (event, context) => {
  var action = event.action || "scan";

  if (action === "scan") {
    return await scanOrphans();
  } else if (action === "clean") {
    var batchSize = event.batchSize || 100;
    var maxBatches = event.maxBatches || 10; // 单次最多删 1000 条
    return await cleanOrphans(batchSize, maxBatches);
  } else if (action === "cleanAll") {
    return await cleanAllOrphans();
  } else {
    return { code: -1, msg: "未知 action，支持: scan / clean / cleanAll" };
  }
};

// 扫描统计孤儿文档数量
async function scanOrphans() {
  try {
    // 查询 _openid 不存在 或 为空字符串 的文档
    var countRes = await db.collection("user_data")
      .where(_.or([
        { _openid: _.exists(false) },
        { _openid: "" },
        { _openid: null }
      ]))
      .count();
    return {
      code: 0,
      msg: "扫描完成",
      total: countRes.total,
      tip: "确认数量合理后，调用 action: 'clean' 执行清理"
    };
  } catch (e) {
    // 集合不存在
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      return { code: 0, msg: "user_data 集合不存在，无需清理", total: 0 };
    }
    return { code: -1, msg: "扫描失败", err: e.message };
  }
}

// 批量清理孤儿文档
async function cleanOrphans(batchSize, maxBatches) {
  try {
    var totalDeleted = 0;
    var remaining = 0;

    for (var batch = 0; batch < maxBatches; batch++) {
      // 查询一批孤儿文档
      var res = await db.collection("user_data")
        .where(_.or([
          { _openid: _.exists(false) },
          { _openid: "" },
          { _openid: null }
        ]))
        .limit(batchSize)
        .get();

      if (!res.data || res.data.length === 0) {
        remaining = 0;
        break;
      }

      // 逐条删除（云数据库不支持批量 delete by query）
      var deletedInBatch = 0;
      for (var i = 0; i < res.data.length; i++) {
        try {
          await db.collection("user_data").doc(res.data[i]._id).remove();
          deletedInBatch++;
        } catch (e) {
          console.log("[cleanOrphans] 删除失败, id:", res.data[i]._id, e.message);
        }
      }
      totalDeleted += deletedInBatch;

      // 本批不足 batchSize，说明已清理完
      if (res.data.length < batchSize) {
        remaining = 0;
        break;
      }
    }

    // 统计剩余
    var countRes = await db.collection("user_data")
      .where(_.or([
        { _openid: _.exists(false) },
        { _openid: "" },
        { _openid: null }
      ]))
      .count();
    remaining = countRes.total;

    console.log("[cleanOrphans] 本次删除:", totalDeleted, "剩余:", remaining);
    return {
      code: 0,
      msg: "清理完成",
      deleted: totalDeleted,
      remaining: remaining,
      tip: remaining > 0 ? "仍有剩余，可再次调用 action: 'clean' 继续" : "全部清理完成"
    };
  } catch (e) {
    return { code: -1, msg: "清理失败", err: e.message, deleted: totalDeleted };
  }
}

// 循环清理直到全部删除（注意可能超时）
async function cleanAllOrphans() {
  try {
    var totalDeleted = 0;
    var maxRounds = 50; // 最多循环 50 轮（每轮 100 条，最多 5000 条）
    var remaining = 0;

    for (var round = 0; round < maxRounds; round++) {
      var res = await db.collection("user_data")
        .where(_.or([
          { _openid: _.exists(false) },
          { _openid: "" },
          { _openid: null }
        ]))
        .limit(100)
        .get();

      if (!res.data || res.data.length === 0) {
        remaining = 0;
        break;
      }

      for (var i = 0; i < res.data.length; i++) {
        try {
          await db.collection("user_data").doc(res.data[i]._id).remove();
          totalDeleted++;
        } catch (e) {
          console.log("[cleanAllOrphans] 删除失败, id:", res.data[i]._id, e.message);
        }
      }
    }

    var countRes = await db.collection("user_data")
      .where(_.or([
        { _openid: _.exists(false) },
        { _openid: "" },
        { _openid: null }
      ]))
      .count();
    remaining = countRes.total;

    console.log("[cleanAllOrphans] 累计删除:", totalDeleted, "剩余:", remaining);
    return {
      code: 0,
      msg: remaining === 0 ? "全部清理完成" : "部分清理（达到最大轮数限制）",
      totalDeleted: totalDeleted,
      remaining: remaining,
      tip: remaining > 0 ? "仍有剩余，可再次调用 action: 'cleanAll' 继续" : "全部清理完成"
    };
  } catch (e) {
    return { code: -1, msg: "清理失败", err: e.message, totalDeleted: totalDeleted };
  }
}
