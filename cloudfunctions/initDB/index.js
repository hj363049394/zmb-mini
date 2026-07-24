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
      await db.collection(name).count();
      results.push({ collection: name, status: "exists" });
    } catch (e) {
      if (e.errCode === -1) {
        try {
          await db.createCollection(name);
          results.push({ collection: name, status: "created" });
        } catch (createErr) {
          results.push({ collection: name, status: "create_failed", error: createErr.message });
        }
      } else {
        results.push({ collection: name, status: "exists" });
      }
    }
  }

  return {
    code: 0,
    msg: "初始化完成",
    results,
  };
};
