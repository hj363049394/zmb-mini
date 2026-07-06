const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const aggregate = db.command.aggregate;

/**
 * 临时云函数：细分统计 user_data 孤儿文档分布
 * 用于决策历史数据处理方案（清理空文档 vs 找回业务数据）
 *
 * 部署后调用方式：
 *   wx.cloud.callFunction({ name: "checkOrphanDetail" })
 *
 * 统计维度：
 *   1. 内容分布：有/无 typeData / globalBusinessData
 *   2. 更新行为：created_at === updated_at（从未更新）vs 有过更新
 *   3. 时间分布：按月统计孤儿创建量
 *   4. 容量评估：估算孤儿文档占用存储
 *   5. 去重预估：按内容指纹去重，估算实际用户数
 *
 * 注意：本云函数只读，不修改任何数据
 */
exports.main = async (event, context) => {
  const result = {
    timestamp: new Date().toISOString(),
    stats: {},
    samples: {},
    recommendation: {}
  };

  // 孤儿文档查询条件：无 _openid
  const orphanFilter = {
    _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
  };

  try {
    // ============ 1. 孤儿总数 ============
    const orphanTotal = (await db.collection("user_data").where(orphanFilter).count()).total;
    result.stats.orphanTotal = orphanTotal;

    if (orphanTotal === 0) {
      result.recommendation = { action: "无需处理", reason: "无孤儿文档" };
      return result;
    }

    // ============ 2. 内容分布统计 ============
    // 2.1 有 typeData（真实业务数据：进度/验收/记账）
    const hasTypeData = (await db.collection("user_data").where({
      ...orphanFilter,
      typeData: _.exists(true).and(_.neq(null)).and(_.neq({}))
    }).count()).total;

    // 2.2 无 typeData 或 typeData 为空对象
    const noTypeData = orphanTotal - hasTypeData;

    // 2.3 有 globalBusinessData（todoCheckStatus / almanacFamilyMembers）
    const hasGlobalBusiness = (await db.collection("user_data").where({
      ...orphanFilter,
      globalBusinessData: _.exists(true).and(_.neq(null)).and(_.neq({}))
    }).count()).total;

    // 2.4 有 globalData.decoration_type（至少选过装修类型）
    const hasDecorationType = (await db.collection("user_data").where({
      ...orphanFilter,
      "globalData.decoration_type": _.exists(true).and(_.neq(""))
    }).count()).total;

    // 2.5 有 globalData.progress_start_date（真正开始过装修）
    const hasProgressStart = (await db.collection("user_data").where({
      ...orphanFilter,
      "globalData.progress_start_date": _.exists(true).and(_.neq(""))
    }).count()).total;

    result.stats.contentDistribution = {
      hasTypeData: hasTypeData,                    // 有真实业务数据（重点找回对象）
      noTypeData: noTypeData,                      // 无业务数据（可清理候选）
      hasGlobalBusiness: hasGlobalBusiness,        // 有跨类型业务数据
      hasDecorationType: hasDecorationType,        // 至少选过装修类型
      hasProgressStart: hasProgressStart,          // 真正开始过装修
      typeDataRatio: (hasTypeData / orphanTotal * 100).toFixed(2) + "%",
      noTypeDataRatio: (noTypeData / orphanTotal * 100).toFixed(2) + "%"
    };

    // ============ 3. 更新行为统计 ============
    // 拉取前 1000 条孤儿样本，统计 created_at === updated_at 的比例
    // （云数据库 where 不支持字段间比较，需拉到云函数内存比对）
    const sampleLimit = 1000;
    const sampleRes = await db.collection("user_data")
      .where(orphanFilter)
      .limit(sampleLimit)
      .get();
    const samples = sampleRes.data;

    let neverUpdated = 0;       // created_at === updated_at
    let hasBeenUpdated = 0;     // updated_at > created_at
    let totalSizeBytes = 0;
    let validForDedup = 0;      // 可用于去重指纹的文档数
    const contentFingerprints = {};  // 内容指纹 → 出现次数

    for (var i = 0; i < samples.length; i++) {
      var doc = samples[i];

      // 3.1 更新行为判断
      var created = doc.created_at;
      var updated = doc.updated_at;
      var createdTime = created ? new Date(created).getTime() : 0;
      var updatedTime = updated ? new Date(updated).getTime() : 0;

      if (createdTime === updatedTime || !updated) {
        neverUpdated++;
      } else {
        hasBeenUpdated++;
      }

      // 3.2 容量评估：估算单条文档大小（JSON 序列化字节数）
      try {
        var docStr = JSON.stringify(doc);
        totalSizeBytes += Buffer.byteLength(docStr, "utf8");
      } catch (e) {}

      // 3.3 去重指纹：decoration_type + 有无 typeData + 有无 globalBusinessData
      // （粗粒度指纹，仅用于估算重复率，非精确去重）
      if (doc.globalData && doc.globalData.decoration_type) {
        var fingerprint = doc.globalData.decoration_type + "|" +
                          (doc.typeData && Object.keys(doc.typeData).length > 0 ? "T" : "F") + "|" +
                          (doc.globalBusinessData && Object.keys(doc.globalBusinessData).length > 0 ? "B" : "F");
        contentFingerprints[fingerprint] = (contentFingerprints[fingerprint] || 0) + 1;
        validForDedup++;
      }
    }

    result.stats.updateBehavior = {
      sampleSize: samples.length,
      neverUpdated: neverUpdated,
      hasBeenUpdated: hasBeenUpdated,
      neverUpdatedRatio: samples.length > 0
        ? (neverUpdated / samples.length * 100).toFixed(2) + "%"
        : "N/A",
      hasBeenUpdatedRatio: samples.length > 0
        ? (hasBeenUpdated / samples.length * 100).toFixed(2) + "%"
        : "N/A",
      note: "neverUpdated = created_at === updated_at（创建后从未更新，多为登录自动创建的空壳）"
    };

    // ============ 4. 容量评估 ============
    var avgDocSizeKB = samples.length > 0
      ? totalSizeBytes / samples.length / 1024
      : 0;
    var estimatedTotalSizeMB = avgDocSizeKB * orphanTotal / 1024;

    result.stats.sizeEstimation = {
      sampleSize: samples.length,
      totalSampleSizeKB: (totalSizeBytes / 1024).toFixed(2),
      avgDocSizeKB: avgDocSizeKB.toFixed(2),
      estimatedTotalSizeMB: estimatedTotalSizeMB.toFixed(2),
      estimatedTotalSizeGB: (estimatedTotalSizeMB / 1024).toFixed(4),
      note: "基于样本平均大小 × 孤儿总数估算"
    };

    // ============ 5. 去重预估（按内容指纹）============
    var fingerprintArr = Object.keys(contentFingerprints).map(function(key) {
      return { fingerprint: key, count: contentFingerprints[key] };
    }).sort(function(a, b) { return b.count - a.count; });

    result.stats.dedupEstimation = {
      validForDedup: validForDedup,
      uniqueFingerprints: fingerprintArr.length,
      topFingerprints: fingerprintArr.slice(0, 10),
      note: "指纹 = decoration_type + 有无typeData + 有无globalBusinessData（粗粒度，仅估算）"
    };

    // ============ 6. 时间分布（按月）============
    // 用 aggregate 按月分组统计
    try {
      const timeDistRes = await db.collection("user_data")
        .aggregate()
        .match(orphanFilter)
        .group({
          _id: {
            year: aggregate.dateToString({
              date: "$created_at",
              format: "%Y",
              timezone: "Asia/Shanghai"
            }),
            month: aggregate.dateToString({
              date: "$created_at",
              format: "%m",
              timezone: "Asia/Shanghai"
            })
          },
          count: aggregate.sum(1)
        })
        .sort({ _id: 1 })
        .end();

      result.stats.timeDistribution = {
        totalMonths: timeDistRes.list.length,
        byMonth: timeDistRes.list.map(function(item) {
          return {
            month: item._id.year + "-" + item._id.month,
            count: item.count
          };
        }),
        note: "按 created_at 月份分组，用于判断孤儿来源（某月激增=版本Bug）"
      };
    } catch (aggErr) {
      result.stats.timeDistribution = { error: aggErr.message };
    }

    // ============ 7. 样本展示 ============
    // 7.1 有 typeData 的孤儿样本（重点找回对象）
    var hasTypeDataSamples = [];
    try {
      const htRes = await db.collection("user_data").where({
        ...orphanFilter,
        typeData: _.exists(true).and(_.neq(null)).and(_.neq({}))
      }).limit(3).get();
      hasTypeDataSamples = htRes.data.map(function(doc) {
        return {
          _id: doc._id,
          decoration_type: doc.globalData ? doc.globalData.decoration_type : null,
          typeDataKeys: doc.typeData ? Object.keys(doc.typeData) : [],
          typeDataSize: doc.typeData ? JSON.stringify(doc.typeData).length : 0,
          created_at: doc.created_at,
          updated_at: doc.updated_at
        };
      });
    } catch (e) {}

    // 7.2 空 typeData 的孤儿样本（清理候选）
    var emptySamples = [];
    try {
      const emptyRes = await db.collection("user_data").where({
        ...orphanFilter,
        typeData: _.or([_.exists(false), _.eq(null), _.eq({})])
      }).limit(3).get();
      emptySamples = emptyRes.data.map(function(doc) {
        return {
          _id: doc._id,
          decoration_type: doc.globalData ? doc.globalData.decoration_type : null,
          hasTypeData: false,
          created_at: doc.created_at,
          updated_at: doc.updated_at
        };
      });
    } catch (e) {}

    result.samples = {
      hasTypeDataOrphans: hasTypeDataSamples,
      emptyOrphans: emptySamples
    };

    // ============ 8. 方案建议 ============
    var noTypeDataRatio = noTypeData / orphanTotal;
    var hasTypeDataRatio = hasTypeData / orphanTotal;

    if (hasTypeDataRatio < 0.01) {
      // 有业务数据的孤儿 < 1%
      result.recommendation = {
        primaryAction: "方案G：清理空文档",
        reason: "有 typeData 的孤儿仅 " + hasTypeData + " 条（" +
                (hasTypeDataRatio * 100).toFixed(2) + "%），可直接清理空文档",
        steps: [
          "1. 清理无 typeData 且 created_at === updated_at 的孤儿（约 " + noTypeData + " 条）",
          "2. 保留有 typeData 的孤儿（" + hasTypeData + " 条）待后续处理",
          "3. 修复 user/index.js login Bug，避免继续产生新孤儿",
          "4. 6 个月后再次评估剩余孤儿"
        ],
        estimatedCleanCount: noTypeData,
        estimatedRetainCount: hasTypeData
      };
    } else if (hasTypeDataRatio < 0.10) {
      // 有业务数据的孤儿 1-10%
      result.recommendation = {
        primaryAction: "方案L：清理空文档 + 保留有业务数据的",
        reason: "有 typeData 的孤儿 " + hasTypeData + " 条（" +
                (hasTypeDataRatio * 100).toFixed(2) + "%），值得找回",
        steps: [
          "1. 清理无 typeData 且 created_at === updated_at 的孤儿",
          "2. 保留有 typeData 的孤儿，加找回入口（方案H）",
          "3. 修复 user/index.js login Bug",
          "4. 6 个月后清理仍无人认领的孤儿"
        ],
        estimatedCleanCount: noTypeData,
        estimatedRetainCount: hasTypeData
      };
    } else {
      // 有业务数据的孤儿 > 10%
      result.recommendation = {
        primaryAction: "方案H：找回入口 + 修复 login Bug",
        reason: "有 typeData 的孤儿 " + hasTypeData + " 条（" +
                (hasTypeDataRatio * 100).toFixed(2) + "%），占比高，需找回",
        steps: [
          "1. 暂不清理任何孤儿",
          "2. 加找回入口（方案H）",
          "3. 修复 user/index.js login Bug",
          "4. 长期监控孤儿增长趋势"
        ],
        estimatedCleanCount: 0,
        estimatedRetainCount: orphanTotal
      };
    }

  } catch (e) {
    result.error = e.message;
    result.errorStack = e.stack;
  }

  return result;
};
