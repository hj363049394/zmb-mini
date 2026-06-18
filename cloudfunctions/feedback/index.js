const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

/**
 * 意见反馈云函数
 * 支持提交反馈和查询反馈列表
 */

async function ensureCollection() {
  try {
    await db.collection("feedback").count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try {
        await db.createCollection("feedback");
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
    case "submit":
      return await submit(openid, event);
    case "getList":
      return await getList(openid, event);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function submit(openid, event) {
  var { content, contact, category } = event;
  if (!content || !content.trim()) {
    return { code: -1, msg: "请输入反馈内容" };
  }
  if (content.trim().length > 500) {
    return { code: -1, msg: "反馈内容不能超过500字" };
  }

  try {
    await db.collection("feedback").add({
      data: {
        _openid: openid,
        content: content.trim(),
        contact: (contact || "").trim(),
        category: category || "其他",
        status: "pending",
        reply: "",
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    });
    return { code: 0, msg: "提交成功" };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection();
      try {
        await db.collection("feedback").add({
          data: {
            _openid: openid,
            content: content.trim(),
            contact: (contact || "").trim(),
            category: category || "其他",
            status: "pending",
            reply: "",
            createdAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        });
        return { code: 0, msg: "提交成功" };
      } catch (retryErr) {
        return { code: -1, msg: "提交失败(重试)" };
      }
    }
    return { code: -1, msg: "提交失败" };
  }
}

async function getList(openid, event) {
  var page = event.page || 1;
  var pageSize = event.pageSize || 20;
  try {
    var countRes = await db.collection("feedback").where({ _openid: openid }).count();
    var total = countRes.total;
    var listRes = await db.collection("feedback")
      .where({ _openid: openid })
      .orderBy("createdAt", "desc")
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .get();

    return {
      code: 0,
      data: {
        list: listRes.data,
        total: total,
        hasMore: total > page * pageSize
      }
    };
  } catch (e) {
    return { code: -1, msg: "查询失败" };
  }
}
