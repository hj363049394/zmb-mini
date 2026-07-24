const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const COLLECTION = "knowledge_favorites";

// 确保集合存在
async function ensureCollection() {
  try {
    await db.collection(COLLECTION).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try { await db.createCollection(COLLECTION); } catch (c) {}
    }
  }
}

// 分批拉取（云函数 get() 默认只返回 100 条）
async function fetchAllRecords(query) {
  var allData = [];
  var batchSize = 100;
  var skip = 0;
  while (true) {
    var batch = await db.collection(COLLECTION)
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
    case "add":
      return await addFavorite(openid, event);
    case "remove":
      return await removeFavorite(openid, event);
    case "list":
      return await listFavorites(openid, event);
    case "removeAll":
      return await removeAllFavorites(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

// 添加收藏（幂等：同 key 已存在则直接返回已有 _id）
async function addFavorite(openid, event) {
  try {
    await ensureCollection();
    var favKey = event.favKey;
    if (!favKey) return { code: -1, msg: "缺少 favKey" };

    // 先查是否已存在（幂等）
    var existRes = await db.collection(COLLECTION)
      .where({ openid: openid, favKey: favKey })
      .limit(1)
      .get();
    if (existRes.data && existRes.data.length > 0) {
      return { code: 0, msg: "已存在", record_id: existRes.data[0]._id, existed: true };
    }

    // created_at：批量同步时保留本地原始时间，新建用服务器时间
    var createdAt = event.created_at;
    if (createdAt) {
      var t = new Date(createdAt);
      createdAt = isNaN(t.getTime()) ? db.serverDate() : t;
    } else {
      createdAt = db.serverDate();
    }

    var res = await db.collection(COLLECTION).add({
      data: {
        openid: openid,
        favKey: favKey,           // 唯一键 {source}_{id}
        source: event.source || "",
        id: event.id || "",
        title: event.title || "",
        categoryId: event.categoryId || 0,
        categoryName: event.categoryName || "",
        archiveNo: event.archiveNo || "",
        created_at: createdAt
      }
    });
    return { code: 0, msg: "收藏成功", record_id: res._id };
  } catch (e) {
    return { code: -1, msg: "收藏失败", err: e };
  }
}

// 移除收藏（按 favKey）
async function removeFavorite(openid, event) {
  try {
    var favKey = event.favKey;
    if (!favKey) return { code: -1, msg: "缺少 favKey" };
    var res = await db.collection(COLLECTION)
      .where({ openid: openid, favKey: favKey })
      .remove();
    return { code: 0, msg: "已取消收藏", removed: res.stats.removed };
  } catch (e) {
    return { code: -1, msg: "取消失败", err: e };
  }
}

// 列表（全量拉取，用于本地同步）
// localIds：客户端本地已知的 _id 列表，用于认领孤儿记录（早期未写 openid 的）
async function listFavorites(openid, event) {
  try {
    await ensureCollection();
    // 认领孤儿记录
    var localIds = event.localIds;
    if (localIds && Array.isArray(localIds) && localIds.length > 0) {
      for (var i = 0; i < localIds.length; i++) {
        try {
          var docRes = await db.collection(COLLECTION).doc(localIds[i]).get();
          if (docRes.data && (!docRes.data.openid || docRes.data.openid === '' || docRes.data.openid === null)) {
            await db.collection(COLLECTION).doc(localIds[i]).update({
              data: { openid: openid }
            });
          }
        } catch (e) {}
      }
    }

    var allData = await fetchAllRecords({ openid: openid });
    return { code: 0, list: allData };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, list: [] };
    return { code: -1, msg: "查询失败", err: e };
  }
}

// 清空当前用户全部收藏（清除数据时调用）
async function removeAllFavorites(openid) {
  try {
    var res = await db.collection(COLLECTION)
      .where({ openid: openid })
      .remove();
    return { code: 0, msg: "已清空", removed: res.stats.removed };
  } catch (e) {
    return { code: -1, msg: "清空失败", err: e };
  }
}
