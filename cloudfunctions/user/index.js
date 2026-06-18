const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const COLLECTIONS = ["users", "bookkeeping", "budgets", "checklist_results", "tucao_posts", "tucao_replies", "tucao_useful"];

async function ensureCollection(name) {
  try {
    await db.collection(name).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      try {
        await db.createCollection(name);
        console.log("集合已创建:", name);
      } catch (createErr) {
        console.error("创建集合失败:", name, createErr);
      }
    }
  }
}

async function ensureAllCollections() {
  for (const name of COLLECTIONS) {
    await ensureCollection(name);
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  switch (event.type) {
    case "login":
      return await login(openid, event.code);
    case "getProfile":
      return await getProfile(openid);
    case "updateProfile":
      return await updateProfile(openid, event);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function login(openid, code) {
  // 如果是通过 code 调用的，需要先换 openid
  if (!openid && code) {
    try {
      const wxContext = cloud.getWXContext();
      // 云函数场景下，code 已经被云开发处理过，但仍可使用 OPENID
      openid = wxContext.OPENID;
    } catch (e) {
      return { code: -1, msg: "code换取openid失败", err: e };
    }
  }

  if (!openid) {
    return { code: -1, msg: "openid为空" };
  }

  try {
    const res = await db.collection("users").where({ _openid: openid }).get();
    if (res.data.length === 0) {
      await db.collection("users").add({
        data: {
          nickName: "",
          avatarUrl: "",
          city: "杭州",
          area: 0,
          house_age: "",
          tier: "",
          current_stage: 1,
          total_budget: 0,
          created_at: db.serverDate(),
          updated_at: db.serverDate(),
        },
      });
      return { openid, isNew: true };
    }
    return { openid, isNew: false };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureAllCollections();
      try {
        await db.collection("users").add({
          data: {
            nickName: "",
            avatarUrl: "",
            city: "杭州",
            area: 0,
            house_age: "",
            tier: "",
            current_stage: 1,
            total_budget: 0,
            created_at: db.serverDate(),
            updated_at: db.serverDate(),
          },
        });
        return { openid, isNew: true };
      } catch (retryErr) {
        return { code: -1, msg: "登录失败(重试)", err: retryErr };
      }
    }
    return { code: -1, msg: "登录失败", err: e };
  }
}

async function getProfile(openid) {
  try {
    const res = await db.collection("users").where({ _openid: openid }).get();
    if (res.data.length > 0) {
      return { code: 0, data: res.data[0] };
    }
    return { code: -1, msg: "用户不存在" };
  } catch (e) {
    return { code: -1, msg: "获取失败", err: e };
  }
}

async function updateProfile(openid, event) {
  try {
    const updateData = { updated_at: db.serverDate() };
    if (event.nickName !== undefined) updateData.nickName = event.nickName;
    if (event.avatarUrl !== undefined) updateData.avatarUrl = event.avatarUrl;
    if (event.city !== undefined) updateData.city = event.city;
    if (event.area !== undefined) updateData.area = Number(event.area);
    if (event.house_age !== undefined) updateData.house_age = event.house_age;
    if (event.tier !== undefined) updateData.tier = event.tier;

    await db
      .collection("users")
      .where({ _openid: openid })
      .update({ data: updateData });
    return { code: 0, msg: "保存成功" };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureCollection("users");
      try {
        await db
          .collection("users")
          .where({ _openid: openid })
          .update({ data: { updated_at: db.serverDate() } });
        return { code: 0, msg: "保存成功" };
      } catch (retryErr) {
        return { code: -1, msg: "保存失败(重试)", err: retryErr };
      }
    }
    return { code: -1, msg: "保存失败", err: e };
  }
}
