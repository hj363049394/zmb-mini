const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const COLLECTIONS = [
  "users",
  "bookkeeping",
  "budgets",
  "checklist_results",
  "tucao_posts",
  "tucao_replies",
  "tucao_useful",
  "workers",
  "inspirations",
  // 知识库付费下载
  "purchase_records",
  "ad_unlock_records",
  "download_records",
  "knowledge_favorites"
];

exports.main = async (event, context) => {
  const results = [];

  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name);
      results.push({ collection: name, status: "created" });
    } catch (e) {
      // -501001 / -1 / 集合已存在 等错误码都视为已存在
      var errMsg = e.errMsg || e.message || '';
      var errCode = e.errCode;
      if (
        errCode === -501001 ||
        errCode === -1 ||
        errMsg.indexOf('collection already exists') > -1 ||
        errMsg.indexOf('已存在') > -1 ||
        errMsg.indexOf('exist') > -1
      ) {
        results.push({ collection: name, status: "exists" });
      } else {
        results.push({ collection: name, status: "create_failed", error: errMsg, errCode: errCode });
      }
    }
  }

  return {
    code: 0,
    msg: "初始化完成",
    results,
  };
};
