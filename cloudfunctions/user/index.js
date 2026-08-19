const cloud = require("wx-server-sdk");
const auth = require("./auth.js");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const COLLECTIONS = ["users", "bookkeeping", "budgets", "checklist_results", "tucao_posts", "tucao_replies", "tucao_useful", "families"];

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
      return await login(openid);
    case "getProfile":
      return await getProfile(openid);
    case "updateProfile":
      return await updateProfile(openid, event);
    // 手机号绑定/解绑
    case "bindPhone":
      return await bindPhone(openid, event);
    case "unbindPhone":
      return await unbindPhone(openid);
    // V1.14 家庭共享：7 个家庭组 action
    case "createFamily":
      return await createFamily(openid, event);
    case "joinFamily":
      return await joinFamily(openid, event);
    case "leaveFamily":
      return await leaveFamily(openid);
    case "dismissFamily":
      return await dismissFamily(openid);
    case "getFamilyInfo":
      return await getFamilyInfo(openid);
    case "removeMember":
      return await removeMember(openid, event);
    case "regenerateInviteCode":
      return await regenerateInviteCode(openid);
    // V1.14 历史数据合并：3 个 action
    case "getMergePreview":
      return await getMergePreview(openid);
    case "mergeHistoryToFamily":
      return await mergeHistoryToFamily(openid, event);
    case "getFamilyActivities":
      return await getFamilyActivities(openid);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

// ==================== 登录 / 资料 ====================

async function login(openid) {
  try {
    const res = await db.collection("users").where({ _openid: openid }).get();
    if (res.data.length === 0) {
      await db.collection("users").add({
        data: {
          _openid: openid,  // 修复 Bug：云函数 admin 身份 add 不自动注入 _openid，必须手动写
          nickName: "",
          avatarUrl: "",
          city: "杭州",
          area: 0,
          house_age: "",
          tier: "",
          current_stage: 1,
          total_budget: 0,
          // V1.14：家庭共享字段（懒加载，默认无家庭组）
          family_id: "",
          family_role: "",
          family_joined_at: 0,
          created_at: db.serverDate(),
          updated_at: db.serverDate(),
        },
      });
      // V1.14：返回 family_id（新建用户无家庭组）
      return { openid, isNew: true, family_id: "", family_role: "", isPhoneAuthorized: false, maskedPhone: "" };
    }
    // V1.14：返回 family_id/family_role（懒加载，老用户字段不存在则返回空）
    const user = res.data[0];
    return {
      openid,
      isNew: false,
      family_id: user.family_id || "",
      family_role: user.family_role || "",
      family_joined_at: user.family_joined_at || 0,
      // 手机号授权状态（跨设备自动识别）
      isPhoneAuthorized: !!user.masked_phone,
      maskedPhone: user.masked_phone || ""
    };
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf("NOT_EXIST") > -1)) {
      await ensureAllCollections();
      try {
        await db.collection("users").add({
          data: {
            _openid: openid,
            nickName: "",
            avatarUrl: "",
            city: "杭州",
            area: 0,
            house_age: "",
            tier: "",
            current_stage: 1,
            total_budget: 0,
            family_id: "",
            family_role: "",
            family_joined_at: 0,
            created_at: db.serverDate(),
            updated_at: db.serverDate(),
          },
        });
        return { openid, isNew: true, family_id: "", family_role: "", isPhoneAuthorized: false, maskedPhone: "" };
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

    // V1.14 修复：同步更新 families.members 数组中本人的 nickName/avatarUrl
    // 否则家庭页成员列表读 members 数组会一直显示"未设置昵称"
    try {
      const userRes = await db.collection("users").where({ _openid: openid }).limit(1).get();
      if (userRes.data && userRes.data.length > 0 && userRes.data[0].family_id) {
        const familyId = userRes.data[0].family_id;
        const famRes = await db.collection("families").doc(familyId).get();
        if (famRes.data && Array.isArray(famRes.data.members)) {
          var members = famRes.data.members;
          var changed = false;
          for (var i = 0; i < members.length; i++) {
            if (members[i].openid === openid) {
              if (event.nickName !== undefined && members[i].nickName !== event.nickName) {
                members[i].nickName = event.nickName;
                changed = true;
              }
              if (event.avatarUrl !== undefined && members[i].avatarUrl !== event.avatarUrl) {
                members[i].avatarUrl = event.avatarUrl;
                changed = true;
              }
              break;
            }
          }
          if (changed) {
            await db.collection("families").doc(familyId).update({
              data: { members: members, updated_at: db.serverDate() }
            });
          }
        }
      }
    } catch (syncErr) {
      // 家庭组同步失败不阻塞资料保存
      console.log("[updateProfile] 同步家庭组成员信息失败", syncErr);
    }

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

// ==================== V1.14 家庭共享 ====================
// families 集合文档结构：
// {
//   _openid: owner_openid,      // 户主 openid（云函数 admin add 需手动写）
//   owner_openid: owner_openid, // 户主 openid（冗余字段，便于查询）
//   name: "我家",                // 家庭组名称
//   invite_code: "ABC234",       // 6 位邀请码（31 字符集，排除易混淆字符）
//   members: [                   // 成员列表
//     { openid, nickName, avatarUrl, role, joined_at }
//   ],
//   created_at, updated_at
// }
// users 集合新增字段：family_id, family_role, family_joined_at

// 创建家庭组（自动成为户主）
async function createFamily(openid, event) {
  try {
    await ensureCollection("families");
    // 校验：是否已加入其他家庭组
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在，请重新登录" };
    }
    const user = userRes.data[0];
    if (user.family_id) {
      return { code: -1, msg: "你已在一个家庭组中，请先退出后再创建" };
    }

    var name = (event && event.name) ? String(event.name).trim().slice(0, 20) : "我的家庭";
    // 生成唯一邀请码（重试 5 次防冲突）
    var inviteCode = "";
    for (var i = 0; i < 5; i++) {
      var candidate = auth.generateInviteCode();
      var conflict = await db.collection("families").where({ invite_code: candidate }).count();
      if (conflict.total === 0) {
        inviteCode = candidate;
        break;
      }
    }
    if (!inviteCode) {
      return { code: -1, msg: "邀请码生成失败，请重试" };
    }

    var now = db.serverDate();
    var nowMs = Date.now();
    // 创建家庭组文档
    var familyRes = await db.collection("families").add({
      data: {
        _openid: openid,           // admin add 手动写
        owner_openid: openid,
        name: name,
        invite_code: inviteCode,
        members: [{
          openid: openid,
          nickName: user.nickName || "",
          avatarUrl: user.avatarUrl || "",
          role: auth.FAMILY_ROLE.OWNER,
          joined_at: nowMs
        }],
        activities: [{
          type: "create",
          openid: openid,
          nickName: user.nickName || "",
          detail: "创建了家庭组",
          timestamp: nowMs
        }],
        created_at: now,
        updated_at: now
      }
    });

    // 更新 users：写入 family_id/family_role/family_joined_at
    await db.collection("users").where({ _openid: openid }).update({
      data: {
        family_id: familyRes._id,
        family_role: auth.FAMILY_ROLE.OWNER,
        family_joined_at: nowMs,
        updated_at: now
      }
    });

    return {
      code: 0,
      msg: "家庭组创建成功",
      data: {
        family_id: familyRes._id,
        invite_code: inviteCode,
        name: name,
        role: auth.FAMILY_ROLE.OWNER
      }
    };
  } catch (e) {
    return { code: -1, msg: "创建家庭组失败", err: e.message || String(e) };
  }
}

// 加入家庭组（通过邀请码）
async function joinFamily(openid, event) {
  try {
    var code = auth.normalizeInviteCode(event && event.invite_code);
    if (!auth.isValidInviteCode(code)) {
      return { code: -1, msg: "邀请码格式不正确（6 位字母数字，不含 0/1/I/L/O）" };
    }

    // 校验：是否已加入其他家庭组
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在，请重新登录" };
    }
    const user = userRes.data[0];
    if (user.family_id) {
      return { code: -1, msg: "你已在一个家庭组中，请先退出后再加入" };
    }

    // 查询家庭组
    const familyRes = await db.collection("families").where({ invite_code: code }).get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: "邀请码无效或家庭组不存在" };
    }
    const family = familyRes.data[0];

    // 校验：是否已在成员列表（防重复）
    var alreadyIn = (family.members || []).some(function(m) { return m.openid === openid; });
    if (alreadyIn) {
      return { code: -1, msg: "你已是该家庭成员" };
    }

    // 校验：成员数上限
    if (auth.isFamilyFull((family.members || []).length)) {
      return { code: -1, msg: "家庭组成员已满（上限 " + auth.FAMILY_MAX_MEMBERS + " 人）" };
    }

    var nowMs = Date.now();
    var newMember = {
      openid: openid,
      nickName: user.nickName || "",
      avatarUrl: user.avatarUrl || "",
      role: auth.FAMILY_ROLE.MEMBER,
      joined_at: nowMs
    };

    // 加入家庭组：families.members 添加 + 写入家庭动态 + users 写 family_id
    await db.collection("families").doc(family._id).update({
      data: {
        members: _.push(newMember),
        activities: _.push({
          each: [{
            type: "join",
            openid: openid,
            nickName: user.nickName || "",
            detail: "加入了家庭组",
            timestamp: nowMs
          }],
          slice: -100
        }),
        updated_at: db.serverDate()
      }
    });
    await db.collection("users").where({ _openid: openid }).update({
      data: {
        family_id: family._id,
        family_role: auth.FAMILY_ROLE.MEMBER,
        family_joined_at: nowMs,
        updated_at: db.serverDate()
      }
    });

    return {
      code: 0,
      msg: "加入家庭组成功",
      data: {
        family_id: family._id,
        name: family.name,
        role: auth.FAMILY_ROLE.MEMBER
      }
    };
  } catch (e) {
    return { code: -1, msg: "加入家庭组失败", err: e.message || String(e) };
  }
}

// 退出家庭组（户主不能直接退出，需先解散或转让）
async function leaveFamily(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "你不在任何家庭组中" };
    }

    const familyRes = await db.collection("families").doc(user.family_id).get();
    if (!familyRes.data) {
      // 家庭组已被解散，清理 users 残留字段
      await clearUserFamilyFields(openid);
      return { code: 0, msg: "家庭组已解散，已清理残留信息" };
    }
    const family = familyRes.data;

    // 户主不能直接退出
    if (family.owner_openid === openid) {
      return { code: -1, msg: "户主不能直接退出，请先解散家庭组或转让户主" };
    }

    // G-2 退出数据归属：本人创建的数据 family_id 清空，回归个人
    await clearFamilyIdOnOwnedData(openid, user.family_id);

    // 从成员列表移除 + 写入家庭动态
    var newMembers = (family.members || []).filter(function(m) { return m.openid !== openid; });
    await db.collection("families").doc(user.family_id).update({
      data: {
        members: newMembers,
        activities: _.push({
          each: [{
            type: "leave",
            openid: openid,
            nickName: user.nickName || "",
            detail: "退出了家庭组",
            timestamp: Date.now()
          }],
          slice: -100
        }),
        updated_at: db.serverDate()
      }
    });

    // 清理 users 字段
    await clearUserFamilyFields(openid);

    return { code: 0, msg: "已退出家庭组" };
  } catch (e) {
    return { code: -1, msg: "退出家庭组失败", err: e.message || String(e) };
  }
}

// 解散家庭组（仅户主）
async function dismissFamily(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "你不在任何家庭组中" };
    }
    if (user.family_role !== auth.FAMILY_ROLE.OWNER) {
      return { code: -1, msg: "仅户主可解散家庭组" };
    }

    const familyRes = await db.collection("families").doc(user.family_id).get();
    if (!familyRes.data) {
      await clearUserFamilyFields(openid);
      return { code: 0, msg: "家庭组已不存在" };
    }
    const family = familyRes.data;

    // G-2 解散数据归属：所有成员的本人创建数据 family_id 清空，回归个人
    var members = family.members || [];
    for (var i = 0; i < members.length; i++) {
      try {
        await clearFamilyIdOnOwnedData(members[i].openid, user.family_id);
        await clearUserFamilyFields(members[i].openid);
      } catch (e) {
        console.log("[dismissFamily] 清理成员失败:", members[i].openid, e.message);
      }
    }

    // 删除家庭组文档
    await db.collection("families").doc(user.family_id).remove();

    return { code: 0, msg: "家庭组已解散" };
  } catch (e) {
    return { code: -1, msg: "解散家庭组失败", err: e.message || String(e) };
  }
}

// 获取家庭组信息（含成员列表 + 当前用户角色）
async function getFamilyInfo(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: 0, data: null, msg: "未加入家庭组" };
    }

    const familyRes = await db.collection("families").doc(user.family_id).get();
    if (!familyRes.data) {
      // 家庭组已被解散，清理残留
      await clearUserFamilyFields(openid);
      return { code: 0, data: null, msg: "家庭组已解散" };
    }
    const family = familyRes.data;

    return {
      code: 0,
      data: {
        family_id: family._id,
        name: family.name,
        invite_code: family.invite_code,
        owner_openid: family.owner_openid,
        members: family.members || [],
        current_openid: openid,
        current_role: user.family_role || "",
        created_at: family.created_at
      }
    };
  } catch (e) {
    return { code: -1, msg: "获取家庭组信息失败", err: e.message || String(e) };
  }
}

// 移除成员（仅户主可移除普通成员，不能移除自己）
async function removeMember(openid, event) {
  try {
    var targetOpenid = event && event.member_openid;
    if (!targetOpenid) {
      return { code: -1, msg: "缺少成员 openid" };
    }
    if (targetOpenid === openid) {
      return { code: -1, msg: "不能移除自己，请使用退出或解散功能" };
    }

    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "你不在任何家庭组中" };
    }
    if (user.family_role !== auth.FAMILY_ROLE.OWNER) {
      return { code: -1, msg: "仅户主可移除成员" };
    }

    const familyRes = await db.collection("families").doc(user.family_id).get();
    if (!familyRes.data) {
      return { code: -1, msg: "家庭组不存在" };
    }
    const family = familyRes.data;

    // 校验目标是否在家庭组
    var targetInFamily = (family.members || []).some(function(m) { return m.openid === targetOpenid; });
    if (!targetInFamily) {
      return { code: -1, msg: "该成员不在你的家庭组中" };
    }

    // G-2 移除数据归属：被移除成员本人创建的数据 family_id 清空，回归个人
    await clearFamilyIdOnOwnedData(targetOpenid, user.family_id);

    // 从成员列表移除 + 写入家庭动态
    var newMembers = (family.members || []).filter(function(m) { return m.openid !== targetOpenid; });
    var targetMember = (family.members || []).find(function(m) { return m.openid === targetOpenid; });
    await db.collection("families").doc(user.family_id).update({
      data: {
        members: newMembers,
        activities: _.push({
          each: [{
            type: "remove",
            openid: targetOpenid,
            nickName: (targetMember && targetMember.nickName) || "",
            detail: "被移出家庭组",
            timestamp: Date.now()
          }],
          slice: -100
        }),
        updated_at: db.serverDate()
      }
    });

    // 清理被移除成员的 users 字段
    await clearUserFamilyFields(targetOpenid);

    return { code: 0, msg: "成员已移除" };
  } catch (e) {
    return { code: -1, msg: "移除成员失败", err: e.message || String(e) };
  }
}

// 重新生成邀请码（仅户主）
async function regenerateInviteCode(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "你不在任何家庭组中" };
    }
    if (user.family_role !== auth.FAMILY_ROLE.OWNER) {
      return { code: -1, msg: "仅户主可重新生成邀请码" };
    }

    // 生成新邀请码（重试 5 次防冲突）
    var newCode = "";
    for (var i = 0; i < 5; i++) {
      var candidate = auth.generateInviteCode();
      var conflict = await db.collection("families").where({ invite_code: candidate }).count();
      if (conflict.total === 0) {
        newCode = candidate;
        break;
      }
    }
    if (!newCode) {
      return { code: -1, msg: "邀请码生成失败，请重试" };
    }

    await db.collection("families").doc(user.family_id).update({
      data: {
        invite_code: newCode,
        updated_at: db.serverDate()
      }
    });

    return { code: 0, msg: "邀请码已更新", data: { invite_code: newCode } };
  } catch (e) {
    return { code: -1, msg: "更新邀请码失败", err: e.message || String(e) };
  }
}

// ==================== 内部辅助函数 ====================

// 清理 users 集合的家庭组字段
async function clearUserFamilyFields(openid) {
  try {
    await db.collection("users").where({ _openid: openid }).update({
      data: {
        family_id: "",
        family_role: "",
        family_joined_at: 0,
        updated_at: db.serverDate()
      }
    });
  } catch (e) {
    console.log("[clearUserFamilyFields] 失败:", openid, e.message);
  }
}

// G-2 数据归属处理：本人创建的数据 family_id 清空，回归个人
// 遍历所有需要 family_id 的集合，把本人 openid 创建且 family_id 匹配的文档 family_id 清空
// V1.14 修复：用 where().update() 批量更新，替代逐条 update，大幅减少 DB 调用次数
async function clearFamilyIdOnOwnedData(openid, familyId) {
  if (!openid || !familyId) return;
  var collections = [
    "bookkeeping",     // openid（无下划线）
    "budgets",         // openid
    "progress_data",   // _openid
    "budget_data",     // _openid
    "misc_data",       // _openid
    "inspirations",    // _openid
    "workers",         // _openid
    "todos",           // _openid
    "checklist_results"// openid
  ];
  for (var i = 0; i < collections.length; i++) {
    try {
      var coll = collections[i];
      var field = auth.getOpenidField(coll);
      var query = {};
      query[field] = openid;
      query.family_id = familyId;
      // 统计待清理条数
      var countRes = await db.collection(coll).where(query).count();
      var pendingCount = countRes.total || 0;
      if (pendingCount === 0) continue;

      // where().update() 一次最多 100 条，分批处理
      var processed = 0;
      while (processed < pendingCount) {
        var updateRes = await db.collection(coll).where(query).update({
          data: { family_id: "" }
        });
        var updatedThisBatch = updateRes.stats ? updateRes.stats.updated : 0;
        processed += updatedThisBatch;
        if (updatedThisBatch === 0) break;
        if (processed >= pendingCount) break;
      }
      if (processed > 0) {
        console.log("[clearFamilyIdOnOwnedData]", coll, "清理", processed, "条");
      }
    } catch (e) {
      // 集合不存在或查询失败忽略
    }
  }
}

// ==================== V1.14 历史数据合并 ====================

// 合并范围：需要回填 family_id 的集合（不含 progress_data，因为进度走读时合并）
var MERGE_COLLECTIONS = [
  "bookkeeping",   // openid
  "budgets",       // openid
  "inspirations",  // _openid
  "workers",       // _openid
  "todos"          // _openid
];

// 预览待合并数据统计（用户决定是否合并前展示）
// 返回各集合待合并条数 + 预算冲突信息
async function getMergePreview(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "未加入家庭组，无法合并" };
    }
    var familyId = user.family_id;

    var stats = {};
    var totalPending = 0;
    for (var i = 0; i < MERGE_COLLECTIONS.length; i++) {
      var coll = MERGE_COLLECTIONS[i];
      try {
        var field = auth.getOpenidField(coll);
        // 待合并 = 本人创建 且 family_id 为空（或不存在）
        var ownerQuery = {};
        ownerQuery[field] = openid;
        var countRes = await db.collection(coll).where(ownerQuery).count();
        var total = countRes.total || 0;
        // 已合并 = 本人创建 且 family_id 匹配
        var mergedQuery = {};
        mergedQuery[field] = openid;
        mergedQuery.family_id = familyId;
        var mergedRes = await db.collection(coll).where(mergedQuery).count();
        var merged = mergedRes.total || 0;
        var pending = total - merged;
        if (pending < 0) pending = 0;
        stats[coll] = { total: total, merged: merged, pending: pending };
        totalPending += pending;
      } catch (e) {
        stats[coll] = { total: 0, merged: 0, pending: 0 };
      }
    }

    // 预算冲突检测：本人有预算 + 家庭组有其他成员的预算
    var budgetConflict = null;
    try {
      var myBudgetQuery = {};
      myBudgetQuery[auth.getOpenidField("budgets")] = openid;
      var myBudgetRes = await db.collection("budgets").where(myBudgetQuery).limit(1).get();
      if (myBudgetRes.data && myBudgetRes.data.length > 0) {
        // 查家庭组其他成员的预算
        var familyBudgetRes = await db.collection("budgets").where({ family_id: familyId }).limit(10).get();
        var othersBudgets = [];
        if (familyBudgetRes.data) {
          for (var b = 0; b < familyBudgetRes.data.length; b++) {
            var bOwner = familyBudgetRes.data[b]._openid || familyBudgetRes.data[b].openid;
            if (bOwner !== openid) {
              othersBudgets.push({
                owner_openid: bOwner,
                total_budget: familyBudgetRes.data[b].total_budget || 0
              });
            }
          }
        }
        if (othersBudgets.length > 0) {
          budgetConflict = {
            my_total_budget: myBudgetRes.data[0].total_budget || 0,
            family_budget: othersBudgets[0].total_budget || 0,
            family_budget_owner: othersBudgets[0].owner_openid
          };
        }
      }
    } catch (e) {
      // 预算冲突检测失败忽略
    }

    return {
      code: 0,
      data: {
        stats: stats,
        total_pending: totalPending,
        budget_conflict: budgetConflict,
        family_id: familyId
      }
    };
  } catch (e) {
    return { code: -1, msg: "获取合并预览失败", err: e.message || String(e) };
  }
}

// 执行历史数据合并
// event.budget_choice: "family"（用家庭组预算）| "mine"（用我的覆盖）| "" 无冲突时不传
async function mergeHistoryToFamily(openid, event) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: -1, msg: "未加入家庭组，无法合并" };
    }
    var familyId = user.family_id;
    var budgetChoice = (event && event.budget_choice) || "";

    var mergeStats = {};
    var totalMerged = 0;

    // 1. 批量回填 family_id（bookkeeping/inspirations/workers/todos）
    // V1.14 修复：用 where().update() 批量更新，替代逐条 update，大幅减少 DB 调用次数
    // 条件：owner = 本人 AND family_id != 当前家庭组（幂等，已合并的跳过）
    var backfillCollections = ["bookkeeping", "inspirations", "workers", "todos"];
    for (var i = 0; i < backfillCollections.length; i++) {
      var coll = backfillCollections[i];
      try {
        var field = auth.getOpenidField(coll);
        // 先统计待合并条数（用于展示）
        var countQuery = {};
        countQuery[field] = openid;
        countQuery.family_id = _.neq(familyId);
        var countRes = await db.collection(coll).where(countQuery).count();
        var pendingCount = countRes.total || 0;

        if (pendingCount > 0) {
          // 微信云数据库 where().update() 一次最多更新 100 条，分批处理
          var batchSize = 100;
          var processed = 0;
          while (processed < pendingCount) {
            // update 返回 updated 字段表示实际更新条数
            var updateRes = await db.collection(coll).where(countQuery).update({
              data: { family_id: familyId }
            });
            var updatedThisBatch = updateRes.stats ? updateRes.stats.updated : 0;
            processed += updatedThisBatch;
            if (updatedThisBatch === 0) break; // 无更新则退出
            if (processed >= pendingCount) break;
          }
          mergeStats[coll] = processed;
          totalMerged += processed;
        } else {
          mergeStats[coll] = 0;
        }
      } catch (e) {
        mergeStats[coll] = 0;
      }
    }

    // 2. 预算合并（处理冲突）
    var budgetMerged = false;
    try {
      var myBudgetQuery = {};
      myBudgetQuery[auth.getOpenidField("budgets")] = openid;
      var myBudgetRes = await db.collection("budgets").where(myBudgetQuery).limit(1).get();

      if (myBudgetRes.data && myBudgetRes.data.length > 0) {
        var myBudget = myBudgetRes.data[0];
        // 检查是否有家庭组其他成员的预算
        var familyBudgetRes = await db.collection("budgets").where({ family_id: familyId }).limit(10).get();
        var othersBudget = null;
        if (familyBudgetRes.data) {
          for (var b2 = 0; b2 < familyBudgetRes.data.length; b2++) {
            var bOwner2 = familyBudgetRes.data[b2]._openid || familyBudgetRes.data[b2].openid;
            if (bOwner2 !== openid) {
              othersBudget = familyBudgetRes.data[b2];
              break;
            }
          }
        }

        if (othersBudget) {
          // 有冲突，按用户选择处理
          if (budgetChoice === "mine") {
            // 用我的覆盖：删除其他成员的预算的 family_id，我的预算回填 family_id
            await db.collection("budgets").doc(othersBudget._id).update({
              data: { family_id: "" }
            });
            await db.collection("budgets").doc(myBudget._id).update({
              data: { family_id: familyId }
            });
            budgetMerged = true;
            mergeStats.budgets = 1;
          } else {
            // 默认 "family"：使用家庭组预算，我的预算 family_id 留空
            await db.collection("budgets").doc(myBudget._id).update({
              data: { family_id: "" }
            });
            budgetMerged = true;
            mergeStats.budgets = 0;
          }
        } else {
          // 无冲突，直接回填
          await db.collection("budgets").doc(myBudget._id).update({
            data: { family_id: familyId }
          });
          budgetMerged = true;
          mergeStats.budgets = 1;
        }
      }
    } catch (e) {
      mergeStats.budgets = 0;
    }

    // 3. 写入家庭动态
    var detailParts = [];
    if (mergeStats.bookkeeping > 0) detailParts.push(mergeStats.bookkeeping + " 条记账");
    if (mergeStats.budgets > 0) detailParts.push("预算");
    if (mergeStats.inspirations > 0) detailParts.push(mergeStats.inspirations + " 张灵感图");
    if (mergeStats.workers > 0) detailParts.push(mergeStats.workers + " 个工人");
    if (mergeStats.todos > 0) detailParts.push(mergeStats.todos + " 条待办");
    var detail = detailParts.length > 0 ? ("共享了 " + detailParts.join("、")) : "完成了历史数据合并";

    try {
      await db.collection("families").doc(familyId).update({
        data: {
          activities: _.push({
            each: [{
              type: "merge",
              openid: openid,
              nickName: user.nickName || "",
              detail: detail,
              stats: mergeStats,
              timestamp: Date.now()
            }],
            slice: -100
          }),
          updated_at: db.serverDate()
        }
      });
    } catch (e) {
      // 动态写入失败不影响合并主流程
    }

    return {
      code: 0,
      msg: "历史数据合并完成",
      data: {
        stats: mergeStats,
        total_merged: totalMerged,
        budget_merged: budgetMerged
      }
    };
  } catch (e) {
    return { code: -1, msg: "历史数据合并失败", err: e.message || String(e) };
  }
}

// 获取家庭动态（最近 20 条）
async function getFamilyActivities(openid) {
  try {
    const userRes = await db.collection("users").where({ _openid: openid }).get();
    if (userRes.data.length === 0) {
      return { code: -1, msg: "用户不存在" };
    }
    const user = userRes.data[0];
    if (!user.family_id) {
      return { code: 0, data: [], msg: "未加入家庭组" };
    }

    const familyRes = await db.collection("families").doc(user.family_id).get();
    if (!familyRes.data) {
      return { code: 0, data: [], msg: "家庭组已解散" };
    }

    var activities = familyRes.data.activities || [];
    // 按时间倒序，取最近 20 条
    activities.sort(function(a, b) { return (b.timestamp || 0) - (a.timestamp || 0); });
    var recent = activities.slice(0, 20);

    return {
      code: 0,
      data: {
        activities: recent,
        current_openid: openid
      }
    };
  } catch (e) {
    return { code: -1, msg: "获取家庭动态失败", err: e.message || String(e) };
  }
}

// ==================== 手机号绑定 / 解绑 ====================

// 服务端模拟授权总开关（与客户端 config/phone-auth.js 独立，作为服务端最终防线）
// ⚠️ 主体变更完成后必须改为 false
// 安全说明：
//   - 客户端开关可被用户篡改，仅用于前端 UI 切换
//   - 服务端开关是最终防线，false 时即使客户端传 mockMode:true 也会被忽略
//   - 服务端 mockMode 关闭后，必须通过 cloud.openapi.phonenumber.getPhoneNumber 真实换取手机号
// ✅ 主体变更已完成（企业主体），关闭服务端 mock 模式，强制走真实手机号解密
var SERVER_MOCK_PHONE_AUTH_ENABLED = false;

// 服务端模拟授权预设号码（与客户端 MOCK_PHONE 保持一致）
var SERVER_MOCK_PHONE = "13800008888";
var SERVER_MOCK_MASKED_PHONE = "138****8888";

/**
 * 绑定手机号
 * 两种模式：
 *   1. 正式模式：通过 cloud.openapi.phonenumber.getPhoneNumber 用 wx.getPhoneNumber 返回的 code 换取手机号
 *   2. 模拟模式：直接使用预设手机号（主体变更前测试用，受 SERVER_MOCK_PHONE_AUTH_ENABLED 控制）
 *
 * 安全校验链：
 *   - 客户端 mockMode=true + 服务端开关=true  → 走模拟模式（用预设号码）
 *   - 客户端 mockMode=true + 服务端开关=false → 强制走正式模式（要求 code）
 *   - 客户端 mockMode=false                  → 走正式模式（要求 code）
 *   - 模拟模式下忽略客户端传入的 phone/maskedPhone，强制使用服务端预设号码（防伪造）
 */
async function bindPhone(openid, event) {
  try {
    var phone = "";
    var maskedPhone = "";

    // 服务端最终决策：是否允许走模拟模式
    var allowMock = !!(SERVER_MOCK_PHONE_AUTH_ENABLED && event.mockMode);

    if (allowMock) {
      // 模拟模式：强制使用服务端预设号码（忽略客户端传入值，防伪造）
      phone = SERVER_MOCK_PHONE;
      maskedPhone = SERVER_MOCK_MASKED_PHONE;
    } else {
      // 正式模式：通过 cloud.openapi.phonenumber.getPhoneNumber 用 code 换取真实手机号
      // （旧版 cloud.getOpenData 是 cloudID 解密接口，list 期望是 cloudID 字符串数组；
      //   而 wx.getPhoneNumber 回调返回的是 code，两者不匹配，会触发
      //   getOpenData:fail The "string" argument must be of type string... 类型错误）
      if (!event.code) {
        return { success: false, message: "缺少授权 code，请重新点击授权按钮" };
      }
      var phoneRes = await cloud.openapi.phonenumber.getPhoneNumber({
        code: event.code
      });
      var phoneInfo = phoneRes && phoneRes.phoneInfo;
      if (phoneInfo && phoneInfo.phoneNumber) {
        phone = phoneInfo.phoneNumber;
        maskedPhone = maskPhone(phone);
      } else {
        return { success: false, message: "获取手机号失败" };
      }
    }

    if (!phone || !maskedPhone) {
      return { success: false, message: "手机号为空" };
    }

    // 写入 users 表
    await db.collection("users").where({ _openid: openid }).update({
      data: {
        phone: phone,
        masked_phone: maskedPhone,
        phone_bound_at: db.serverDate(),
        phone_bind_mode: allowMock ? "mock" : "real", // 标记绑定模式，便于后续审计
        updated_at: db.serverDate()
      }
    });

    return { success: true, maskedPhone: maskedPhone };
  } catch (e) {
    console.error("[bindPhone] 绑定手机号失败:", e);
    return { success: false, message: "绑定失败: " + (e.message || String(e)) };
  }
}

/**
 * 解绑手机号
 */
async function unbindPhone(openid) {
  try {
    await db.collection("users").where({ _openid: openid }).update({
      data: {
        phone: "",
        masked_phone: "",
        phone_unbound_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    });

    return { success: true };
  } catch (e) {
    console.error("[unbindPhone] 解绑手机号失败:", e);
    return { success: false, message: "解绑失败: " + (e.message || String(e)) };
  }
}

/**
 * 手机号脱敏：138****1234
 */
function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone;
  return phone.substring(0, 3) + "****" + phone.substring(7);
}
