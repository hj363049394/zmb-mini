const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const aggregate = db.command.aggregate;

/**
 * 临时云函数：统计 typeDataSize 分布
 * 用于决策清理策略（区分空壳 vs 有真实数据的孤儿）
 *
 * 调用方式：
 *   wx.cloud.callFunction({ name: "checkTypeDataSize" })
 *
 * 统计内容：
 *   1. typeDataSize 桶分布：< 100B / 100B-1KB / 1KB-10KB / > 10KB
 *   2. 各桶样本展示
 *   3. 清理建议
 *
 * 注意：本云函数只读，不修改任何数据
 * 超时设置：建议 20 秒
 */
exports.main = async (event, context) => {
  var orphanFilter = {
    _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
  };

  try {
    // ============ 1. 拉取有 typeData 的孤儿样本（最多 1000 条）============
    // 云数据库不支持按 JSON 字符串长度查询，需拉到云函数内存计算
    var sampleSize = 1000;
    var sampleRes = await db.collection("user_data")
      .where({
        typeData: _.exists(true).and(_.neq(null)).and(_.neq({})),
        _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
      })
      .limit(sampleSize)
      .get();
    var samples = sampleRes.data;

    // ============ 2. 按 typeDataSize 分桶 ============
    var buckets = {
      empty: { count: 0, desc: "< 50 字节（空结构如 {rough:{}}）", samples: [] },
      tiny: { count: 0, desc: "50-200 字节（仅初始化字段）", samples: [] },
      small: { count: 0, desc: "200 字节-1KB（少量数据）", samples: [] },
      medium: { count: 0, desc: "1KB-10KB（中等数据量）", samples: [] },
      large: { count: 0, desc: "> 10KB（大量真实数据）", samples: [] }
    };

    var totalSizeBytes = 0;
    var sizeList = [];

    for (var i = 0; i < samples.length; i++) {
      var doc = samples[i];
      var typeDataStr = doc.typeData ? JSON.stringify(doc.typeData) : "";
      var size = Buffer.byteLength(typeDataStr, "utf8");
      totalSizeBytes += size;
      sizeList.push(size);

      var sampleInfo = {
        _id: doc._id,
        size: size,
        typeDataKeys: doc.typeData ? Object.keys(doc.typeData) : [],
        decoration_type: doc.globalData ? doc.globalData.decoration_type : null,
        created_at: doc.created_at
      };

      if (size < 50) {
        buckets.empty.count++;
        if (buckets.empty.samples.length < 3) buckets.empty.samples.push(sampleInfo);
      } else if (size < 200) {
        buckets.tiny.count++;
        if (buckets.tiny.samples.length < 3) buckets.tiny.samples.push(sampleInfo);
      } else if (size < 1024) {
        buckets.small.count++;
        if (buckets.small.samples.length < 3) buckets.small.samples.push(sampleInfo);
      } else if (size < 10240) {
        buckets.medium.count++;
        if (buckets.medium.samples.length < 3) buckets.medium.samples.push(sampleInfo);
      } else {
        buckets.large.count++;
        if (buckets.large.samples.length < 3) buckets.large.samples.push(sampleInfo);
      }
    }

    // ============ 3. 统计汇总 ============
    var stats = {
      sampleSize: samples.length,
      totalSizeKB: (totalSizeBytes / 1024).toFixed(2),
      avgSizeBytes: samples.length > 0 ? Math.round(totalSizeBytes / samples.length) : 0,
      maxSizeBytes: sizeList.length > 0 ? Math.max.apply(null, sizeList) : 0,
      minSizeBytes: sizeList.length > 0 ? Math.min.apply(null, sizeList) : 0
    };

    // 计算各桶占比
    Object.keys(buckets).forEach(function(key) {
      buckets[key].ratio = samples.length > 0
        ? (buckets[key].count / samples.length * 100).toFixed(2) + "%"
        : "N/A";
    });

    // ============ 4. 清理建议 ============
    var recommendation = {};
    var emptyPlusTiny = buckets.empty.count + buckets.tiny.count;
    var emptyPlusTinyRatio = samples.length > 0 ? emptyPlusTiny / samples.length : 0;
    var mediumPlusLarge = buckets.medium.count + buckets.large.count;
    var mediumPlusLargeRatio = samples.length > 0 ? mediumPlusLarge / samples.length : 0;

    if (mediumPlusLargeRatio < 0.01) {
      // 有真实数据的孤儿 < 1%
      recommendation = {
        action: "方案G-Plus：批量清理空壳",
        reason: "有真实数据的孤儿（typeDataSize ≥ 1KB）仅 " + mediumPlusLarge + " 条（" +
                (mediumPlusLargeRatio * 100).toFixed(2) + "%），可批量清理 typeDataSize < 200 字节的空壳",
        cleanThreshold: "typeDataSize < 200 字节",
        estimatedCleanCount: emptyPlusTiny,
        estimatedRetainCount: buckets.small.count + mediumPlusLarge,
        steps: [
          "1. 修复 user/index.js login Bug（阻止新空壳产生）",
          "2. 写清理脚本删除 typeDataSize < 200 字节的无 _openid 文档",
          "3. 保留 typeDataSize ≥ 200 字节的孤儿待后续评估",
          "4. 6 个月后再次评估剩余孤儿"
        ]
      };
    } else if (mediumPlusLargeRatio < 0.10) {
      recommendation = {
        action: "方案G-Lite：清理空壳 + 保留有数据的",
        reason: "有真实数据的孤儿 " + mediumPlusLarge + " 条（" +
                (mediumPlusLargeRatio * 100).toFixed(2) + "%），需保留",
        cleanThreshold: "typeDataSize < 200 字节",
        estimatedCleanCount: emptyPlusTiny,
        estimatedRetainCount: buckets.small.count + mediumPlusLarge
      };
    } else {
      recommendation = {
        action: "方案K：不清理，被动修复",
        reason: "有真实数据的孤儿占比高（" +
                (mediumPlusLargeRatio * 100).toFixed(2) + "%），不宜批量清理",
        cleanThreshold: "暂不清理",
        estimatedCleanCount: 0,
        estimatedRetainCount: samples.length
      };
    }

    return {
      timestamp: new Date().toISOString(),
      stats: stats,
      buckets: buckets,
      recommendation: recommendation,
      note: "样本基于前 1000 条有 typeData 的孤儿，typeDataSize = JSON.stringify(typeData).length 的字节数"
    };

  } catch (e) {
    return { error: e.message, errorStack: e.stack };
  }
};
