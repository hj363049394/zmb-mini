const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const aggregate = db.command.aggregate;

/**
 * 临时云函数：细分统计 user_data 孤儿文档分布（优化版）
 * 解决 12 万+ 文档统计超时问题
 *
 * 调用方式：
 *   wx.cloud.callFunction({ name: "checkOrphanDetail", data: { step: 1 } })
 *
 * 分步调用（每步独立，互不依赖）：
 *   step=1: 基础计数（孤儿总数 + 内容分布）
 *   step=2: 更新行为 + 容量评估（基于1000条样本）
 *   step=3: 时间分布（按月，用 aggregate）
 *   step=4: 样本展示（有 typeData 的 + 空的各 3 条）
 *   step=5: 方案建议（基于前 4 步结果，传入 stats 参数）
 *
 * 不传 step 默认跑 step=1
 */
exports.main = async (event, context) => {
  var step = (event && event.step) || 1;

  // 孤儿文档查询条件：无 _openid
  var orphanFilter = {
    _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
  };

  try {
    if (step === 1) {
      // ============ Step 1: 基础计数 + 内容分布 ============
      var orphanTotal = (await db.collection("user_data").where(orphanFilter).count()).total;

      if (orphanTotal === 0) {
        return { step: 1, orphanTotal: 0, msg: "无孤儿文档" };
      }

      var hasTypeData = (await db.collection("user_data").where({
        typeData: _.exists(true).and(_.neq(null)).and(_.neq({})),
        _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
      }).count()).total;

      var hasGlobalBusiness = (await db.collection("user_data").where({
        globalBusinessData: _.exists(true).and(_.neq(null)).and(_.neq({})),
        _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
      }).count()).total;

      var hasDecorationType = (await db.collection("user_data").where({
        "globalData.decoration_type": _.exists(true).and(_.neq("")),
        _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
      }).count()).total;

      var hasProgressStart = (await db.collection("user_data").where({
        "globalData.progress_start_date": _.exists(true).and(_.neq("")),
        _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
      }).count()).total;

      return {
        step: 1,
        timestamp: new Date().toISOString(),
        orphanTotal: orphanTotal,
        contentDistribution: {
          hasTypeData: hasTypeData,
          noTypeData: orphanTotal - hasTypeData,
          hasGlobalBusiness: hasGlobalBusiness,
          hasDecorationType: hasDecorationType,
          hasProgressStart: hasProgressStart,
          typeDataRatio: (hasTypeData / orphanTotal * 100).toFixed(2) + "%",
          noTypeDataRatio: ((orphanTotal - hasTypeData) / orphanTotal * 100).toFixed(2) + "%"
        },
        nextStep: "请调用 step=2 统计更新行为和容量",
        nextStepCall: 'wx.cloud.callFunction({ name: "checkOrphanDetail", data: { step: 2 } })'
      };
    }

    if (step === 2) {
      // ============ Step 2: 更新行为 + 容量评估（基于1000条样本）============
      var sampleLimit = 1000;
      var sampleRes = await db.collection("user_data")
        .where(orphanFilter)
        .limit(sampleLimit)
        .get();
      var samples = sampleRes.data;

      var neverUpdated = 0;
      var hasBeenUpdated = 0;
      var totalSizeBytes = 0;
      var contentFingerprints = {};
      var validForDedup = 0;

      for (var i = 0; i < samples.length; i++) {
        var doc = samples[i];

        var createdTime = doc.created_at ? new Date(doc.created_at).getTime() : 0;
        var updatedTime = doc.updated_at ? new Date(doc.updated_at).getTime() : 0;

        if (createdTime === updatedTime || !doc.updated_at) {
          neverUpdated++;
        } else {
          hasBeenUpdated++;
        }

        try {
          var docStr = JSON.stringify(doc);
          totalSizeBytes += Buffer.byteLength(docStr, "utf8");
        } catch (e) {}

        if (doc.globalData && doc.globalData.decoration_type) {
          var fingerprint = doc.globalData.decoration_type + "|" +
                            (doc.typeData && Object.keys(doc.typeData).length > 0 ? "T" : "F") + "|" +
                            (doc.globalBusinessData && Object.keys(doc.globalBusinessData).length > 0 ? "B" : "F");
          contentFingerprints[fingerprint] = (contentFingerprints[fingerprint] || 0) + 1;
          validForDedup++;
        }
      }

      var avgDocSizeKB = samples.length > 0 ? totalSizeBytes / samples.length / 1024 : 0;
      var fingerprintArr = Object.keys(contentFingerprints).map(function(key) {
        return { fingerprint: key, count: contentFingerprints[key] };
      }).sort(function(a, b) { return b.count - a.count; });

      return {
        step: 2,
        timestamp: new Date().toISOString(),
        updateBehavior: {
          sampleSize: samples.length,
          neverUpdated: neverUpdated,
          hasBeenUpdated: hasBeenUpdated,
          neverUpdatedRatio: samples.length > 0
            ? (neverUpdated / samples.length * 100).toFixed(2) + "%"
            : "N/A",
          hasBeenUpdatedRatio: samples.length > 0
            ? (hasBeenUpdated / samples.length * 100).toFixed(2) + "%"
            : "N/A"
        },
        sizeEstimation: {
          sampleSize: samples.length,
          totalSampleSizeKB: (totalSizeBytes / 1024).toFixed(2),
          avgDocSizeKB: avgDocSizeKB.toFixed(2)
        },
        dedupEstimation: {
          validForDedup: validForDedup,
          uniqueFingerprints: fingerprintArr.length,
          topFingerprints: fingerprintArr.slice(0, 10)
        },
        note: "sizeEstimation.avgDocSizeKB × orphanTotal(来自step1) = 孤儿总占用MB",
        nextStep: "请调用 step=3 统计时间分布",
        nextStepCall: 'wx.cloud.callFunction({ name: "checkOrphanDetail", data: { step: 3 } })'
      };
    }

    if (step === 3) {
      // ============ Step 3: 时间分布（按月，用 aggregate）============
      try {
        var timeDistRes = await db.collection("user_data")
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

        return {
          step: 3,
          timestamp: new Date().toISOString(),
          timeDistribution: {
            totalMonths: timeDistRes.list.length,
            byMonth: timeDistRes.list.map(function(item) {
              return {
                month: item._id.year + "-" + item._id.month,
                count: item.count
              };
            })
          },
          nextStep: "请调用 step=4 查看样本",
          nextStepCall: 'wx.cloud.callFunction({ name: "checkOrphanDetail", data: { step: 4 } })'
        };
      } catch (aggErr) {
        return { step: 3, error: aggErr.message };
      }
    }

    if (step === 4) {
      // ============ Step 4: 样本展示 ============
      var hasTypeDataSamples = [];
      try {
        var htRes = await db.collection("user_data").where({
          typeData: _.exists(true).and(_.neq(null)).and(_.neq({})),
          _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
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

      var emptySamples = [];
      try {
        var emptyRes = await db.collection("user_data").where({
          typeData: _.or([_.exists(false), _.eq(null), _.eq({})]),
          _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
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

      return {
        step: 4,
        timestamp: new Date().toISOString(),
        samples: {
          hasTypeDataOrphans: hasTypeDataSamples,
          emptyOrphans: emptySamples
        },
        nextStep: "请调用 step=5 获取方案建议（需传入 step1 的 orphanTotal 和 hasTypeData）",
        nextStepCall: 'wx.cloud.callFunction({ name: "checkOrphanDetail", data: { step: 5, orphanTotal: 121440, hasTypeData: 500 } })'
      };
    }

    if (step === 5) {
      // ============ Step 5: 方案建议（基于前 4 步结果）============
      var orphanTotal = event.orphanTotal || 0;
      var hasTypeData = event.hasTypeData || 0;

      if (orphanTotal === 0) {
        return { step: 5, recommendation: { action: "无需处理", reason: "无孤儿文档" } };
      }

      var hasTypeDataRatio = hasTypeData / orphanTotal;
      var noTypeData = orphanTotal - hasTypeData;

      if (hasTypeDataRatio < 0.01) {
        return {
          step: 5,
          recommendation: {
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
          }
        };
      } else if (hasTypeDataRatio < 0.10) {
        return {
          step: 5,
          recommendation: {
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
          }
        };
      } else {
        return {
          step: 5,
          recommendation: {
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
          }
        };
      }
    }

    return { error: "未知 step，请传 step=1/2/3/4/5" };

  } catch (e) {
    return { step: step, error: e.message, errorStack: e.stack };
  }
};
