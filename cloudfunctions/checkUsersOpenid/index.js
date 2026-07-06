const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const aggregate = db.command.aggregate;

/**
 * 临时云函数：统计 users / user_data 集合的 _openid 完整性
 * 用于评估方案F（按 users._openid 反查匹配 user_data 孤儿）的可行性
 *
 * 部署后调用方式：
 *   wx.cloud.callFunction({ name: "checkUsersOpenid" })
 *   或在云开发控制台「云函数」→「测试」直接调用
 *
 * 返回字段说明：
 *   - users.total / user_data.total: 集合总文档数
 *   - withOpenid: 有 _openid 的文档数
 *   - withoutOpenid: 无 _openid 的文档数（孤儿）
 *   - ratio: _openid 完整率（百分比）
 *   - samples: 孤儿文档样本（前 5 条，用于人工核对字段结构）
 *   - crossMatch: users 与 user_data 的交叉匹配预览（前 20 条 users）
 */
exports.main = async (event, context) => {
  const result = {
    timestamp: new Date().toISOString(),
    users: {},
    user_data: {},
    crossMatch: {}
  };

  // ============ 1. users 集合统计 ============
  try {
    const usersTotal = (await db.collection("users").count()).total;
    const usersWithOpenid = (await db.collection("users").where({
      _openid: _.exists(true).and(_.neq("").and(_.neq(null)))
    }).count()).total;
    const usersWithoutOpenid = (await db.collection("users").where({
      _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
    }).count()).total;

    // 取 5 条孤儿样本（用于人工核对字段结构）
    let usersSamples = [];
    if (usersWithoutOpenid > 0) {
      const sampleRes = await db.collection("users")
        .where({ _openid: _.or([_.exists(false), _.eq(""), _.eq(null)]) })
        .limit(5)
        .get();
      usersSamples = sampleRes.data.map(function(doc) {
        return {
          _id: doc._id,
          _openid: doc._openid,
          nickName: doc.nickName,
          city: doc.city,
          area: doc.area,
          created_at: doc.created_at
        };
      });
    }

    result.users = {
      total: usersTotal,
      withOpenid: usersWithOpenid,
      withoutOpenid: usersWithoutOpenid,
      ratio: usersTotal > 0 ? (usersWithOpenid / usersTotal * 100).toFixed(2) + "%" : "N/A",
      samples: usersSamples
    };
  } catch (e) {
    result.users = { error: e.message, errCode: e.errCode };
  }

  // ============ 2. user_data 集合统计 ============
  try {
    const udTotal = (await db.collection("user_data").count()).total;
    const udWithOpenid = (await db.collection("user_data").where({
      _openid: _.exists(true).and(_.neq("").and(_.neq(null)))
    }).count()).total;
    const udWithoutOpenid = (await db.collection("user_data").where({
      _openid: _.or([_.exists(false), _.eq(""), _.eq(null)])
    }).count()).total;

    // 取 5 条孤儿样本
    let udSamples = [];
    if (udWithoutOpenid > 0) {
      const sampleRes = await db.collection("user_data")
        .where({ _openid: _.or([_.exists(false), _.eq(""), _.eq(null)]) })
        .limit(5)
        .get();
      udSamples = sampleRes.data.map(function(doc) {
        return {
          _id: doc._id,
          _openid: doc._openid,
          hasGlobalData: !!(doc.globalData && Object.keys(doc.globalData).length > 0),
          hasTypeData: !!(doc.typeData && Object.keys(doc.typeData).length > 0),
          decoration_type: doc.globalData ? doc.globalData.decoration_type : null,
          created_at: doc.created_at,
          updated_at: doc.updated_at
        };
      });
    }

    result.user_data = {
      total: udTotal,
      withOpenid: udWithOpenid,
      withoutOpenid: udWithoutOpenid,
      ratio: udTotal > 0 ? (udWithOpenid / udTotal * 100).toFixed(2) + "%" : "N/A",
      samples: udSamples
    };
  } catch (e) {
    result.user_data = { error: e.message, errCode: e.errCode };
  }

  // ============ 3. 交叉匹配预览（方案F可行性评估）============
  // 取前 20 条 users（有 _openid 的），看能否在 user_data 孤儿中按内容特征匹配
  try {
    if (result.users.withOpenid > 0) {
      const usersPreview = await db.collection("users")
        .where({ _openid: _.exists(true).and(_.neq("").and(_.neq(null))) })
        .limit(20)
        .get();

      // 同时取前 50 条 user_data 孤儿用于匹配尝试
      let orphansPreview = [];
      if (result.user_data.withoutOpenid > 0) {
        const orphRes = await db.collection("user_data")
          .where({ _openid: _.or([_.exists(false), _.eq(""), _.eq(null)]) })
          .limit(50)
          .get();
        orphansPreview = orphRes.data;
      }

      // 尝试按 nickName + city + area 匹配
      let matchedCount = 0;
      const matchDetails = [];
      for (var i = 0; i < usersPreview.data.length; i++) {
        var u = usersPreview.data[i];
        for (var j = 0; j < orphansPreview.length; j++) {
          var ud = orphansPreview[j];
          // 匹配条件：nickName 非空且相等 + city 相等 + area 相等
          if (u.nickName && u.nickName !== "" &&
              ud.globalData && ud.globalData.nickName === u.nickName &&
              (u.city === ud.globalData.city || !ud.globalData.city) &&
              (u.area === ud.globalData.area || !ud.globalData.area)) {
            matchedCount++;
            matchDetails.push({
              user_openid: u._openid,
              user_nickName: u.nickName,
              orphan_id: ud._id,
              orphan_created_at: ud.created_at
            });
            break;
          }
        }
      }

      result.crossMatch = {
        sampleSize: usersPreview.data.length,
        orphanSampleSize: orphansPreview.length,
        matchedCount: matchedCount,
        matchRate: usersPreview.data.length > 0
          ? (matchedCount / usersPreview.data.length * 100).toFixed(2) + "%"
          : "N/A",
        details: matchDetails,
        note: "样本匹配率仅作参考，实际全量匹配率可能不同。nickName 为空的 user_data 无法匹配。"
      };
    } else {
      result.crossMatch = {
        skipped: true,
        reason: "users 集合无 _openid 完整文档，方案F不可行"
      };
    }
  } catch (e) {
    result.crossMatch = { error: e.message, errCode: e.errCode };
  }

  // ============ 4. 方案F可行性结论 ============
  result.conclusion = {};
  if (result.users.ratio && result.users.ratio !== "N/A") {
    const ratioNum = parseFloat(result.users.ratio);
    if (ratioNum >= 95) {
      result.conclusion.feasibility = "可行（users._openid 完整率 ≥ 95%）";
      result.conclusion.recommendation = "建议实施方案F：按 users._openid 反查匹配 user_data 孤儿";
    } else if (ratioNum >= 70) {
      result.conclusion.feasibility = "部分可行（users._openid 完整率 70-95%）";
      result.conclusion.recommendation = "方案F可覆盖大部分，剩余走方案H找回入口";
    } else {
      result.conclusion.feasibility = "不可行（users._openid 完整率 < 70%）";
      result.conclusion.recommendation = "users 集合本身也脏，建议直接走方案H + 方案G清理";
    }
  }

  return result;
};
