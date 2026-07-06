const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 全量数据同步云函数
 * 支持 pullAll（拉取所有数据）和 pushAll（推送所有数据）
 * 数据存储在 user_data 集合中，每个用户一个文档
 *
 * 修复历史：云函数 admin 身份 add 不自动注入 _openid，旧数据可能缺失该字段
 * pullAll 增加孤儿记录认领逻辑：按 _openid 查不到时，认领无 _openid 的记录
 */

// 确保 user_data 集合存在
async function ensureCollection() {
  try {
    await db.collection("user_data").count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try {
        await db.createCollection("user_data");
      } catch (err) {
        console.error("创建集合失败:", err);
      }
    }
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.action) {
    case "pullAll":
      return await pullAll(openid);
    case "pushAll":
      return await pushAll(openid, event.data);
    case "hasData":
      return await hasData(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

// 检查云端是否有用户数据
async function hasData(openid) {
  try {
    var res = await db.collection("user_data").where({ _openid: openid }).get();
    var doc = res.data[0];
    if (doc && doc.globalData && doc.globalData.decoration_type) {
      return { code: 0, hasData: true };
    }
    return { code: 0, hasData: false };
  } catch (e) {
    return { code: -1, msg: "查询失败", err: e.message };
  }
}

// 拉取所有数据
// 1. 先按 _openid 精准查
// 2. 查不到时，查所有无 _openid 的孤儿记录并认领（修复历史 add 缺 _openid 的 bug）
async function pullAll(openid) {
  try {
    // 1. 按 _openid 精准查
    var res = await db.collection("user_data").where({ _openid: openid }).get();
    if (res.data.length > 0) {
      return { code: 0, data: res.data[0] };
    }

    // 2. 查不到：检查是否有无 _openid 的孤儿记录（历史 bug 产生）
    //    用 _.or 查询：_openid 不存在 / 空串 / null
    var orphansRes = await db.collection("user_data").where(
      _.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }])
    ).get();

    if (orphansRes.data.length > 0) {
      // 认领第一条孤儿记录
      var orphan = orphansRes.data[0];
      await db.collection("user_data").doc(orphan._id).update({
        data: { _openid: openid }
      });
      console.log('[pullAll] 认领孤儿记录:', orphan._id, '→ openid:', openid);
      // 重新查询返回认领后的数据
      var claimedRes = await db.collection("user_data").doc(orphan._id).get();
      return { code: 0, data: claimedRes.data };
    }

    return { code: 0, data: null };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection();
      return { code: 0, data: null };
    }
    return { code: -1, msg: "拉取失败", err: e.message };
  }
}

function deepMerge(target, source) {
  if (!source) return target || {};
  if (!target) return source;
  var result = {};
  for (var key in target) {
    result[key] = target[key];
  }
  for (var key in source) {
    if (typeof source[key] === 'object' && source[key] !== null && !Array.isArray(source[key])) {
      result[key] = deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

async function pushAll(openid, data) {
  if (!data) return { code: -1, msg: "无数据" };

  try {
    var existing = await db.collection("user_data").where({ _openid: openid }).get();

    var incomingGlobal = data.globalData || {};
    var incomingTypeData = data.typeData || {};

    var doc;
    if (existing.data.length > 0) {
      var existingDoc = existing.data[0];
      var mergedGlobal = deepMerge(existingDoc.globalData || {}, incomingGlobal);
      var mergedTypeData = deepMerge(existingDoc.typeData || {}, incomingTypeData);

      doc = {
        globalData: mergedGlobal,
        typeData: mergedTypeData,
        updated_at: db.serverDate()
      };
      await db.collection("user_data").doc(existingDoc._id).update({ data: doc });
    } else {
      // 新建文档：手动写入 _openid（云函数 admin 身份 add 不自动注入）
      doc = {
        _openid: openid,
        globalData: incomingGlobal,
        typeData: incomingTypeData,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      };
      await db.collection("user_data").add({ data: doc });
    }

    return { code: 0, msg: "同步成功" };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection();
      try {
        var doc2 = {
          _openid: openid,
          globalData: data.globalData || {},
          typeData: data.typeData || {},
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        };
        await db.collection("user_data").add({ data: doc2 });
        return { code: 0, msg: "同步成功" };
      } catch (retryErr) {
        return { code: -1, msg: "同步失败(重试)", err: retryErr.message };
      }
    }
    return { code: -1, msg: "同步失败", err: e.message };
  }
}
