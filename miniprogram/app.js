var stageMigration = require('./data/stageMigration.js');

// 方案2 工具函数：数组按 _id/id 去重合并（与 sync 云函数 mergeArrayById 保持一致）
// 用于 mergeCloudToLocalDeep 中多端数据合并（A 端记账 + B 端记账都保留）
function mergeArrayById(targetArr, sourceArr) {
  if (!targetArr || !targetArr.length) return sourceArr || [];
  if (!sourceArr || !sourceArr.length) return targetArr;
  var merged = [];
  var idMap = {};

  // 判断是否为原始类型数组（字符串/数字/布尔），用值去重
  var isPrimitiveArray = typeof targetArr[0] !== 'object' && targetArr[0] !== null;
  if (isPrimitiveArray) {
    var seen = {};
    for (var i = 0; i < targetArr.length; i++) {
      var val = String(targetArr[i]);
      if (!seen[val]) {
        merged.push(targetArr[i]);
        seen[val] = true;
      }
    }
    for (var j = 0; j < sourceArr.length; j++) {
      var sVal = String(sourceArr[j]);
      if (!seen[sVal]) {
        merged.push(sourceArr[j]);
        seen[sVal] = true;
      }
    }
    return merged;
  }

  // 对象数组：按 _id/id 去重
  for (var i2 = 0; i2 < targetArr.length; i2++) {
    var id = targetArr[i2]._id || targetArr[i2].id || ('__idx_' + i2);
    merged.push(targetArr[i2]);
    idMap[id] = merged.length - 1;
  }
  for (var j2 = 0; j2 < sourceArr.length; j2++) {
    var sid = sourceArr[j2]._id || sourceArr[j2].id;
    if (sid && idMap[sid] !== undefined) {
      merged[idMap[sid]] = deepMergeObj(merged[idMap[sid]], sourceArr[j2]);
    } else {
      merged.push(sourceArr[j2]);
      if (sid) idMap[sid] = merged.length - 1;
    }
  }
  return merged;
}

// 方案2 工具函数：对象深合并（与 sync 云函数 deepMerge 保持一致）
// source 优先级高（覆盖 target 同 key），用于 mergeCloudToLocalDeep 中对象类字段合并
function deepMergeObj(target, source) {
  if (!source) return target || {};
  if (!target) return source;
  var result = {};
  for (var key in target) {
    if (target.hasOwnProperty(key)) result[key] = target[key];
  }
  for (var key2 in source) {
    if (!source.hasOwnProperty(key2)) continue;
    if (Array.isArray(source[key2])) {
      result[key2] = mergeArrayById(target[key2] || [], source[key2]);
    } else if (typeof source[key2] === 'object' && source[key2] !== null) {
      result[key2] = deepMergeObj(target[key2], source[key2]);
    } else {
      result[key2] = source[key2];
    }
  }
  return result;
}

// V1.14.1：子阶段状态按时间戳合并（与 sync 云函数 mergeSubStageStatus 逻辑一致）
// 解决 mergeProgressToLocalDeep 原"本地优先"策略导致家人修改的进度无法同步到本地的问题
// 策略：
//   - 本地时间戳 > 云端时间戳 → 本地刚修改，保留本地（防 pull-merge-push 自覆盖）
//   - 本地时间戳 < 云端时间戳 → 家人修改更新，用云端（同步家人进度）
//   - 时间戳相等 → 保留本地（与云函数一致）
//   - 双方都无时间戳（历史数据）→ 按优先级合并（completed > in_progress > pending）
//   - 一方有时间戳 → 有时间戳的优先（更新过）
var SUB_STATUS_PRIORITY = { completed: 3, in_progress: 2, pending: 1 };
function mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated) {
  localStatus = localStatus || {};
  cloudStatus = cloudStatus || {};
  localUpdated = localUpdated || {};
  cloudUpdated = cloudUpdated || {};

  var merged = {};
  var allKeys = {};
  for (var k in localStatus) { if (localStatus.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in cloudStatus) { if (cloudStatus.hasOwnProperty(k2)) allKeys[k2] = true; }

  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var lVal = localStatus[key];
    var cVal = cloudStatus[key];
    var lTime = localUpdated[key] || 0;
    var cTime = cloudUpdated[key] || 0;

    if (lVal === undefined && cVal !== undefined) {
      merged[key] = cVal;
    } else if (cVal === undefined && lVal !== undefined) {
      merged[key] = lVal;
    } else if (lTime === 0 && cTime === 0) {
      // 双方都无时间戳（历史数据）→ 按优先级合并
      var lPri = SUB_STATUS_PRIORITY[lVal] || 0;
      var cPri = SUB_STATUS_PRIORITY[cVal] || 0;
      merged[key] = cPri > lPri ? cVal : lVal;
    } else {
      // 有时间戳 → 最新修改为准（相等时保留本地）
      merged[key] = cTime > lTime ? cVal : lVal;
    }
  }
  return merged;
}

// V1.14.1：合并子阶段时间戳（取较大值，保留最新修改记录）
function mergeSubStageUpdatedAtMap(localUpdated, cloudUpdated) {
  localUpdated = localUpdated || {};
  cloudUpdated = cloudUpdated || {};
  var merged = {};
  var allKeys = {};
  for (var k in localUpdated) { if (localUpdated.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in cloudUpdated) { if (cloudUpdated.hasOwnProperty(k2)) allKeys[k2] = true; }
  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var l = localUpdated[key] || 0;
    var c = cloudUpdated[key] || 0;
    merged[key] = Math.max(l, c);
  }
  return merged;
}

App({
  onLaunch: function () {
    // 检测小程序新版本（微信后台静默下载，下载完成后提示用户重启更新）
    this.checkUpdate();

    // stage_id 全局唯一化本地数据迁移（幂等，按 STAGES_VERSION 标记触发）
    // 云端数据回写由 pullCloudData→applyCloudDataToLocal 内的二次迁移处理
    try {
      stageMigration.runLocalMigration();
    } catch (e) {
      console.error('[stageMigration] 本地迁移异常', e);
    }

    // V1.14：从本地存储恢复 family_id（登录后会从云端拉取最新值覆盖）
    try {
      var savedFamilyId = wx.getStorageSync("family_id");
      var savedFamilyRole = wx.getStorageSync("family_role");
      if (savedFamilyId) {
        this.globalData.family_id = savedFamilyId;
        this.globalData.family_role = savedFamilyRole || "";
      }
    } catch (e) {}

    // 从本地存储恢复手机号授权状态（登录后会从云端拉取最新值覆盖）
    try {
      this.globalData.isPhoneAuthorized = !!wx.getStorageSync("phone_authorized");
      this.globalData.maskedPhone = wx.getStorageSync("phone_masked") || "";
    } catch (e) {}

    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
      this.globalData.openid = "local_dev_user";
      this.globalData.isNew = true;
      this.globalData.cloudAvailable = false;
      return;
    }

    try {
      wx.cloud.init({
        env: "cloud1-d0gc2bbth663a7319",
        traceUser: true,
      });
      console.log("云开发初始化成功");
    } catch (e) {
      console.error("云开发初始化失败", e);
      this.globalData.openid = "local_dev_user";
      this.globalData.isNew = true;
      this.globalData.cloudAvailable = false;
      return;
    }

    this.login();
  },

  onShow: function () {
    // 前台时检查并重试待同步数据（修复 pushAllToCloud 静默失败丢数据问题）
    if (this.globalData.openid && this.globalData.openid !== "local_dev_user") {
      this.retryPendingSync();
      // V1.14 G-6：先刷新 family_id 一致性（用户可能在其他端加入/退出家庭组）
      // 修复竞态：refreshFamilyId 完成后再决定是否 pullCloudData
      // refreshFamilyId resolve(true)=family_id 变化已内部触发 pullCloudData
      //              resolve(false)=未变化，这里作为兜底拉取一次最新数据
      var self = this;
      this.refreshFamilyId().then(function (changed) {
        if (!changed) {
          self.pullCloudData();
        }
      }).catch(function () {
        // refreshFamilyId 失败时仍兜底拉取
        self.pullCloudData();
      });
    }
  },

  onHide: function () {
    // 切后台时自动推送数据到云端
    this.pushAllToCloud();
  },

  // 页面不存在兜底：空 path 或非法路径重定向到首页，避免 onPageNotFound 报错和白屏
  onPageNotFound: function () {
    wx.reLaunch({ url: '/pages/progress/index' });
  },

  // 检测小程序新版本：微信客户端后台静默下载，下载完成后弹窗提示用户重启更新
  // 注意：onUpdateReady 仅在真机（线上版/体验版）触发，开发者工具不会触发
  checkUpdate: function () {
    if (!wx.canIUse('getUpdateManager')) return;
    try {
      var updateManager = wx.getUpdateManager();
      updateManager.onCheckForUpdate(function (res) {
        console.log('[checkUpdate] 是否有新版本:', res.hasUpdate);
      });
      updateManager.onUpdateReady(function () {
        wx.showModal({
          title: '更新提示',
          content: '新版本已准备好，是否重启应用？',
          confirmText: '重启更新',
          cancelText: '稍后',
          confirmColor: '#C2410C',
          success: function (res) {
            if (res.confirm) {
              updateManager.applyUpdate();
            }
          }
        });
      });
      updateManager.onUpdateFailed(function () {
        wx.showToast({ title: '新版本下载失败，请检查网络', icon: 'none' });
      });
    } catch (e) {
      console.error('[checkUpdate] 异常', e);
    }
  },

  login: function () {
    var self = this;
    console.log("开始登录流程...");

    var loginTimeout = setTimeout(function () {
      if (!self.globalData.openid) {
        console.warn("云函数登录超时(8s)，使用本地模式");
        self.globalData.openid = "local_dev_user";
        self.globalData.isNew = true;
        self.globalData.cloudAvailable = false;
        // 触发所有订阅的回调（支持多页面订阅）
        self._notifyLoginCallbacks({ openid: "local_dev_user", isNew: true });
      }
    }, 8000);

    console.log("调用云函数 user...");
    wx.cloud.callFunction({
      name: "user",
      data: { type: "login" },
      success: function (res) {
        clearTimeout(loginTimeout);
        console.log("云函数登录结果:", JSON.stringify(res.result));
        if (res.result && res.result.openid) {
          self.globalData.openid = res.result.openid;
          self.globalData.isNew = res.result.isNew;
          // V1.14：存 family_id/family_role 到 globalData + 本地
          self.globalData.family_id = res.result.family_id || "";
          self.globalData.family_role = res.result.family_role || "";
          self.globalData.family_joined_at = res.result.family_joined_at || 0;
          try {
            wx.setStorageSync("family_id", self.globalData.family_id);
            wx.setStorageSync("family_role", self.globalData.family_role);
          } catch (e) {}
          // 同步手机号授权状态（跨设备自动识别）
          self.globalData.isPhoneAuthorized = !!res.result.isPhoneAuthorized;
          self.globalData.maskedPhone = res.result.maskedPhone || "";
          try {
            wx.setStorageSync("phone_authorized", self.globalData.isPhoneAuthorized);
            wx.setStorageSync("phone_masked", self.globalData.maskedPhone);
          } catch (e) {}
          console.log("登录成功，openid:", res.result.openid, "family_id:", self.globalData.family_id);
          // 登录成功后，从云端拉取数据同步到本地
          self.pullCloudData();
          // 触发所有订阅的回调（支持多页面订阅）
          self._notifyLoginCallbacks(res.result);
        } else {
          console.error("登录返回异常:", res.result);
          self.globalData.openid = "local_dev_user";
          self.globalData.isNew = true;
          self.globalData.cloudAvailable = false;
          self._notifyLoginCallbacks({ openid: "local_dev_user", isNew: true });
        }
      },
      fail: function (err) {
        clearTimeout(loginTimeout);
        console.error("云函数登录失败，使用本地模式", err);
        self.globalData.openid = "local_dev_user";
        self.globalData.isNew = true;
        self.globalData.cloudAvailable = false;
        self._notifyLoginCallbacks({ openid: "local_dev_user", isNew: true });
      },
    });
  },

  // V1.14 G-6：刷新 family_id 一致性（用户可能在其他端加入/退出家庭组）
  // 通过 getProfile 拉取最新的 family_id/family_role，发现变化时更新本地 + 触发数据重拉
  // 返回 Promise，resolve(true) 表示 family_id 发生变化（已触发 pullCloudData），resolve(false) 表示未变化
  refreshFamilyId: function () {
    var self = this;
    if (!this.globalData.openid || this.globalData.openid === "local_dev_user") return Promise.resolve(false);
    if (this.globalData.cloudAvailable === false) return Promise.resolve(false);
    if (this._refreshingFamilyId) return Promise.resolve(false); // 防重入
    this._refreshingFamilyId = true;

    return this.callCloudFunction("user", { type: "getProfile", openid: this.globalData.openid }).then(function (res) {
      self._refreshingFamilyId = false;
      if (res.code === 0 && res.data) {
        var newFamilyId = res.data.family_id || "";
        var newRole = res.data.family_role || "";
        var oldFamilyId = self.globalData.family_id || "";
        // family_id 发生变化（加入/退出/被移除/被解散）
        if (newFamilyId !== oldFamilyId) {
          console.log("[refreshFamilyId] family_id 变化:", oldFamilyId, "→", newFamilyId);
          self.globalData.family_id = newFamilyId;
          self.globalData.family_role = newRole;
          self.globalData.family_joined_at = res.data.family_joined_at || 0;
          try {
            wx.setStorageSync("family_id", newFamilyId);
            wx.setStorageSync("family_role", newRole);
          } catch (e) {}
          // family_id 变化后重新拉取云端数据（共享范围变了）
          // V1.14 修复：family_id 变为空（退出/被移除/解散）时跳过 prePush
          if (!newFamilyId) {
            self.pullCloudData(true);
          } else {
            self.pullCloudData();
          }
          return true;
        }
      }
      return false;
    }).catch(function () {
      self._refreshingFamilyId = false;
      return false;
    });
  },

  // V1.14：家庭组状态变更后调用（创建/加入/退出/解散/移除后）
  // 更新 globalData + 本地存储，并触发数据重拉
  updateFamilyState: function (familyId, familyRole) {
    this.globalData.family_id = familyId || "";
    this.globalData.family_role = familyRole || "";
    try {
      wx.setStorageSync("family_id", this.globalData.family_id);
      wx.setStorageSync("family_role", this.globalData.family_role);
    } catch (e) {}
    // family_id 变化后重新拉取云端数据（共享范围变了）
    // V1.14 修复：退出/解散家庭组（familyId 为空）时跳过 prePush
    // 避免把合并后的本地数据推送到云端覆盖本人原始数据
    if (familyId) {
      this.pullCloudData();
    } else {
      this.pullCloudData(true);
    }
  },

  // ========== 登录回调订阅机制（支持多页面订阅） ==========
  // 旧实现：loginCallback 覆盖式赋值，多页面订阅会相互覆盖
  // 新实现：loginCallbacks 数组，支持多页面订阅，login 完成后全部触发
  _notifyLoginCallbacks: function (result) {
    var callbacks = this.loginCallbacks || [];
    this.loginCallbacks = []; // 清空，避免重复触发
    for (var i = 0; i < callbacks.length; i++) {
      try {
        if (typeof callbacks[i] === 'function') callbacks[i](result);
      } catch (e) {
        console.error('[loginCallback] 回调执行异常', e);
      }
    }
    // 兼容旧代码：单数 loginCallback 也触发一次
    if (typeof this.loginCallback === 'function' && this._legacyCallbackUsed) {
      this._legacyCallbackUsed = false;
      try { this.loginCallback(result); } catch (e) {}
    }
  },

  // 订阅 login 完成回调（推荐页面使用此方法）
  addLoginCallback: function (cb) {
    if (typeof cb !== 'function') return;
    // 若 login 已完成，立即触发
    if (this.globalData.openid) {
      cb({ openid: this.globalData.openid, isNew: this.globalData.isNew });
      return;
    }
    if (!this.loginCallbacks) this.loginCallbacks = [];
    this.loginCallbacks.push(cb);
  },

  // ========== 全量数据同步 ==========

  // 方案R：分别调用三个子 action（pullProgress/pullBudget/pullMisc），每个返回 < 1MB，彻底消除超限
  // V1.14 修复：增加 skipPrePush 参数，退出家庭组时跳过 prePush，避免合并数据覆盖云端原始数据
  pullCloudData: function (skipPrePush) {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return Promise.resolve();

    var localHasData = !!wx.getStorageSync("decoration_type");

    // 关键修复：pull 前先推送本地数据，确保本地最新数据已上行
    // V1.14 修复：skipPrePush=true 时跳过（退出家庭组场景，避免合并数据覆盖云端原始数据）
    var prePushPromise = Promise.resolve();
    if (localHasData && !skipPrePush) {
      prePushPromise = self.pushAllToCloud().catch(function(err) {
        console.log('[pullCloudData] 预推送失败，继续 pull', err);
        return null;
      });
    }

    return prePushPromise.then(function() {
      // 方案R：先单独调 pullProgress（触发完整迁移 migrateAllFromUserData），完成后再并行 pullBudget + pullMisc
      // 避免三个子 action 并行时各自触发迁移导致并发读 user_data
      return self.callCloudFunction("sync", { action: "pullProgress" }).catch(function(e) {
        console.log('[pullCloudData] pullProgress 失败', e);
        return null;
      });
    }).then(function (progressRes) {
      // pullProgress 完成后，并行拉取 budget + misc（此时迁移已完成，直接读新集合）
      return Promise.all([
        Promise.resolve(progressRes),
        self.callCloudFunction("sync", { action: "pullBudget" }).catch(function(e) { console.log('[pullCloudData] pullBudget 失败', e); return null; }),
        self.callCloudFunction("sync", { action: "pullMisc" }).catch(function(e) { console.log('[pullCloudData] pullMisc 失败', e); return null; })
      ]);
    }).then(function (results) {
      var progressRes = results[0];
      var budgetRes = results[1];
      var miscRes = results[2];

      // 合并为旧 user_data 格式（在客户端合并，不占用云函数响应限制）
      var cloudDoc = { globalData: {}, typeData: {}, globalBusinessData: {} };
      var hasAny = false;

      if (progressRes && progressRes.code === 0 && progressRes.data) {
        cloudDoc.globalData = progressRes.data.globalData || {};
        cloudDoc.typeData = progressRes.data.typeData || {};
        hasAny = true;
      }
      if (budgetRes && budgetRes.code === 0 && budgetRes.data) {
        var bTypeData = budgetRes.data.typeData || {};
        var bTypes = Object.keys(bTypeData);
        for (var i = 0; i < bTypes.length; i++) {
          if (!cloudDoc.typeData[bTypes[i]]) cloudDoc.typeData[bTypes[i]] = {};
          var bTd = bTypeData[bTypes[i]];
          if (bTd.budgetData) cloudDoc.typeData[bTypes[i]].budgetData = bTd.budgetData;
          if (bTd.bookkeepingSummary) cloudDoc.typeData[bTypes[i]].bookkeepingSummary = bTd.bookkeepingSummary;
        }
        hasAny = true;
      }
      if (miscRes && miscRes.code === 0 && miscRes.data) {
        if (miscRes.data.todoCheckStatus) cloudDoc.globalBusinessData.todoCheckStatus = miscRes.data.todoCheckStatus;
        if (miscRes.data.almanacFamilyMembers) cloudDoc.globalBusinessData.almanacFamilyMembers = miscRes.data.almanacFamilyMembers;
        hasAny = true;
      }

      if (!hasAny) {
        if (localHasData) {
          console.log("云端无数据，本地数据已推送");
        }
        return;
      }

      if (localHasData) {
        console.log("本地和云端都有数据，使用云端数据覆盖本地（本地已预推送）");
      } else {
        console.log("本地无数据，从云端拉取");
      }

      self.applyCloudDataToLocal(cloudDoc);
    }).catch(function (err) {
      console.log("云端数据拉取失败，使用本地数据", err);
      if (localHasData) {
        self.pushAllToCloud();
      }
    });
  },

  // 将云端数据写入本地存储
  applyCloudDataToLocal: function (cloudDoc) {
    var globalData = cloudDoc.globalData || {};
    var typeData = cloudDoc.typeData || {};
    var globalBusinessData = cloudDoc.globalBusinessData || {};

    // 写入全局数据
    if (globalData.decoration_type) {
      wx.setStorageSync("decoration_type", globalData.decoration_type);
    }
    if (globalData.currentStageIndex !== undefined) {
      wx.setStorageSync("currentStageIndex", globalData.currentStageIndex);
    }
    if (globalData.currentSubIndex !== undefined) {
      wx.setStorageSync("currentSubIndex", globalData.currentSubIndex);
    }
    if (globalData.progress_start_date) {
      wx.setStorageSync("progress_start_date", globalData.progress_start_date);
    }
    if (globalData.prep_completed_items) {
      wx.setStorageSync("prep_completed_items", globalData.prep_completed_items);
    }
    if (globalData.sf_completed_items) {
      wx.setStorageSync("sf_completed_items", globalData.sf_completed_items);
    }
    if (globalData.sf_custom_items) {
      wx.setStorageSync("sf_custom_items", globalData.sf_custom_items);
    }

    // 写入各类型数据
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = typeData[type];
      if (!td) continue;

      if (td.completedSubs) {
        wx.setStorageSync(type + "_completedSubs", td.completedSubs);
      }
      if (td.subStageStatus) {
        wx.setStorageSync(type + "_subStageStatus", td.subStageStatus);
      }
      if (td.subStageUpdatedAt) {
        wx.setStorageSync(type + "_subStageUpdatedAt", td.subStageUpdatedAt);
      }
      if (td.customSubs) {
        wx.setStorageSync(type + "_custom_subs", td.customSubs);
      }
      if (td.budgetData) {
        wx.setStorageSync(type + "_budgetData", td.budgetData);
      }
      // 以下字段已拆分到独立集合，不通过 user_data 同步：
      // - checkResults/checklistResults/checklistCustom/latestReport → checklist 云函数
      // - bookkeepingRecords/bookkeepingSummary → bookkeeping 云函数
      // - workers → worker 云函数
      // - inspirations → inspiration 云函数
      // 仅保留 budgetData 在 user_data（不含图片，体积小）
    }

    // 写入全局业务数据（跨装修类型共享）
    if (globalBusinessData.todoCheckStatus) {
      wx.setStorageSync("todoCheckStatus", globalBusinessData.todoCheckStatus);
    }
    if (globalBusinessData.almanacFamilyMembers) {
      wx.setStorageSync("almanac_family_members", globalBusinessData.almanacFamilyMembers);
    }

    // 标记已同步
    wx.setStorageSync("_last_cloud_sync", Date.now());
    console.log("云端数据已同步到本地");

    // 云端拉取后重新执行本地迁移（云端可能是旧格式数据）
    try {
      // 临时清除版本标记以强制重跑迁移
      wx.removeStorageSync('stages_migration_version');
      var migrated = stageMigration.runLocalMigration();
      if (migrated) {
        console.log('[stageMigration] 云端数据迁移完成，推送回云端');
        this.pushAllToCloud();
      }
    } catch (e) {
      console.error('[stageMigration] 云端数据迁移异常', e);
    }
  },

  // 方案R：先 pullProgress（触发完整迁移），再并行 pullBudget+pullMisc，再并行 push 三个子集合
  // 避免三个子 action 并行时各自触发迁移导致并发读 user_data
  pushAllToCloud: function () {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return Promise.resolve();
    if (self.globalData.cloudAvailable === false) return Promise.resolve();

    // 第1步：先单独调 pullProgress（触发完整迁移 migrateAllFromUserData），避免并发迁移
    return self.callCloudFunction("sync", { action: "pullProgress" }).catch(function(e) {
      return null;
    }).then(function (progressPull) {
      if (progressPull && progressPull.code === 0 && progressPull.data) {
        self.mergeProgressToLocalDeep(progressPull.data);
      }
      // 第2步：迁移完成后，并行 pull budget + misc（直接读新集合，不触发迁移）
      return Promise.all([
        self.callCloudFunction("sync", { action: "pullBudget" }).catch(function(e) { return null; }),
        self.callCloudFunction("sync", { action: "pullMisc" }).catch(function(e) { return null; })
      ]);
    }).then(function (results) {
      var budgetPull = results[0];
      var miscPull = results[1];
      if (budgetPull && budgetPull.code === 0 && budgetPull.data) {
        self.mergeBudgetToLocalDeep(budgetPull.data);
      }
      if (miscPull && miscPull.code === 0 && miscPull.data) {
        self.mergeMiscToLocalDeep(miscPull.data);
      }
      return null;
    }).then(function () {
      // 第3步：收集本地数据，并行 push 三个子集合（每个 < 1MB）
      var progressData = self.collectProgressData();
      var budgetData = self.collectBudgetData();
      var miscData = self.collectMiscData();

      return Promise.all([
        self.callCloudFunction("sync", { action: "pushProgress", data: progressData }).catch(function(e) { return { code: -1, err: e }; }),
        self.callCloudFunction("sync", { action: "pushBudget", data: budgetData }).catch(function(e) { return { code: -1, err: e }; }),
        self.callCloudFunction("sync", { action: "pushMisc", data: miscData }).catch(function(e) { return { code: -1, err: e }; })
      ]);
    }).then(function (pushResults) {
      var allOk = pushResults[0].code === 0 && pushResults[1].code === 0 && pushResults[2].code === 0;
      if (allOk) {
        wx.setStorageSync("_last_cloud_sync", Date.now());
        wx.removeStorageSync("_pending_sync");
        console.log("全量数据已同步到云端（方案R: 1 pull + 2 pull + 3 push）");
      } else {
        wx.setStorageSync("_pending_sync", Date.now());
        console.log("部分数据同步失败，标记待重试", pushResults);
      }
      return { code: allOk ? 0 : -1, results: pushResults };
    }).catch(function (err) {
      console.log("全量数据同步失败，标记待重试", err);
      wx.setStorageSync("_pending_sync", Date.now());
      return null;
    });
  },

  // 方案R：拆分 mergeCloudToLocalDeep 为三个子函数（每个集合独立合并）
  mergeProgressToLocalDeep: function (progressData) {
    var globalData = progressData.globalData || {};
    var typeData = progressData.typeData || {};

    // 标量：云端优先
    if (globalData.decoration_type) {
      if (!wx.getStorageSync("decoration_type")) {
        wx.setStorageSync("decoration_type", globalData.decoration_type);
      }
    }
    if (globalData.currentStageIndex !== undefined) {
      wx.setStorageSync("currentStageIndex", globalData.currentStageIndex);
    }
    if (globalData.currentSubIndex !== undefined) {
      wx.setStorageSync("currentSubIndex", globalData.currentSubIndex);
    }
    if (globalData.progress_start_date) {
      wx.setStorageSync("progress_start_date", globalData.progress_start_date);
    }
    if (globalData.prep_completed_items) {
      var localPrep = wx.getStorageSync("prep_completed_items") || [];
      wx.setStorageSync("prep_completed_items", mergeArrayById(localPrep, globalData.prep_completed_items));
    }
    if (globalData.sf_completed_items) {
      var localSf = wx.getStorageSync("sf_completed_items") || [];
      wx.setStorageSync("sf_completed_items", mergeArrayById(localSf, globalData.sf_completed_items));
    }
    if (globalData.sf_custom_items) {
      var localSfCustom = wx.getStorageSync("sf_custom_items") || {};
      wx.setStorageSync("sf_custom_items", deepMergeObj(localSfCustom, globalData.sf_custom_items));
    }

    // 各类型数据
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = typeData[type];
      if (!td) continue;
      if (td.completedSubs) {
        var localCompleted = wx.getStorageSync(type + "_completedSubs") || [];
        wx.setStorageSync(type + "_completedSubs", mergeArrayById(localCompleted, td.completedSubs));
      }
      if (td.subStageStatus) {
        // V1.14.1 修复：subStageStatus 改为按时间戳合并（与 sync 云函数一致）
        // 原策略问题（本地优先）：本地有遗留 pending key 时，家人修改的 in_progress/completed
        //   被完全忽略，导致加入家庭组后水电等"进行中"进度无法同步
        // 新策略（按时间戳）：
        //   - 本地时间戳更新 → 保留本地（防 pull-merge-push 自覆盖，保护本地刚改的状态）
        //   - 云端时间戳更新 → 用云端（同步家人最新进度）
        //   - 双方都无时间戳 → 按优先级合并（in_progress > pending）
        var localStatus = wx.getStorageSync(type + "_subStageStatus") || {};
        var localUpdated = wx.getStorageSync(type + "_subStageUpdatedAt") || {};
        var mergedStatus = mergeSubStageStatusByTimestamp(
          localStatus, td.subStageStatus,
          localUpdated, td.subStageUpdatedAt || {}
        );
        wx.setStorageSync(type + "_subStageStatus", mergedStatus);
      }
      if (td.subStageUpdatedAt) {
        // 时间戳取较大值（保留最新修改记录，与云函数 mergeSubStageUpdatedAt 一致）
        var localUpdatedMap = wx.getStorageSync(type + "_subStageUpdatedAt") || {};
        var mergedUpdated = mergeSubStageUpdatedAtMap(localUpdatedMap, td.subStageUpdatedAt);
        wx.setStorageSync(type + "_subStageUpdatedAt", mergedUpdated);
      }
      if (td.customSubs) {
        var localCustomSubs = wx.getStorageSync(type + "_custom_subs") || [];
        wx.setStorageSync(type + "_custom_subs", mergeArrayById(localCustomSubs, td.customSubs));
      }
    }
  },

  mergeBudgetToLocalDeep: function (budgetData) {
    var typeData = budgetData.typeData || {};
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = typeData[type];
      if (!td) continue;
      if (td.budgetData) {
        wx.setStorageSync(type + "_budgetData", td.budgetData);
      }
    }
  },

  mergeMiscToLocalDeep: function (miscData) {
    if (miscData.todoCheckStatus) {
      var localTodoCheck = wx.getStorageSync("todoCheckStatus") || {};
      wx.setStorageSync("todoCheckStatus", deepMergeObj(localTodoCheck, miscData.todoCheckStatus));
    }
    if (miscData.almanacFamilyMembers) {
      var localFamily = wx.getStorageSync("almanac_family_members") || [];
      wx.setStorageSync("almanac_family_members", mergeArrayById(localFamily, miscData.almanacFamilyMembers));
    }
  },

  // 方案2核心：云端数据合并到本地（多端同步核心逻辑）
  // 合并策略：
  //   - 标量：云端优先（A 端的新进度覆盖 B 端的旧进度）
  //   - 数组：合并（A 端记账 + B 端记账都保留，按 _id 去重）
  //   - 对象：递归合并
  // 注意：与 applyCloudDataToLocal 不同，这里不是全量覆盖，而是合并保留本地新增
  mergeCloudToLocalDeep: function (cloudDoc) {
    var globalData = cloudDoc.globalData || {};
    var typeData = cloudDoc.typeData || {};
    var globalBusinessData = cloudDoc.globalBusinessData || {};

    // ===== 标量：云端优先 =====
    if (globalData.decoration_type) {
      // decoration_type 用本地值（用户当前选择的装修类型，不被云端覆盖）
      // 仅当本地为空时才用云端
      if (!wx.getStorageSync("decoration_type")) {
        wx.setStorageSync("decoration_type", globalData.decoration_type);
      }
    }
    // currentStageIndex/currentSubIndex：云端优先（A 端改进度后 B 端应继承）
    if (globalData.currentStageIndex !== undefined) {
      wx.setStorageSync("currentStageIndex", globalData.currentStageIndex);
    }
    if (globalData.currentSubIndex !== undefined) {
      wx.setStorageSync("currentSubIndex", globalData.currentSubIndex);
    }
    // progress_start_date：云端优先（避免本地空值覆盖云端已设置的开工日期）
    if (globalData.progress_start_date) {
      wx.setStorageSync("progress_start_date", globalData.progress_start_date);
    }
    // prep_completed_items / sf_completed_items：数组合并（双方勾选项都保留）
    if (globalData.prep_completed_items) {
      var localPrep = wx.getStorageSync("prep_completed_items") || [];
      wx.setStorageSync("prep_completed_items", mergeArrayById(localPrep, globalData.prep_completed_items));
    }
    if (globalData.sf_completed_items) {
      var localSf = wx.getStorageSync("sf_completed_items") || [];
      wx.setStorageSync("sf_completed_items", mergeArrayById(localSf, globalData.sf_completed_items));
    }
    // sf_custom_items：对象合并（递归）
    if (globalData.sf_custom_items) {
      var localSfCustom = wx.getStorageSync("sf_custom_items") || {};
      wx.setStorageSync("sf_custom_items", deepMergeObj(localSfCustom, globalData.sf_custom_items));
    }

    // ===== 各类型数据 =====
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = typeData[type];
      if (!td) continue;

      // 数组类字段：合并（双方数据都保留）
      if (td.completedSubs) {
        var localCompleted = wx.getStorageSync(type + "_completedSubs") || [];
        wx.setStorageSync(type + "_completedSubs", mergeArrayById(localCompleted, td.completedSubs));
      }
      // inspirations 不通过 user_data 合并，由 inspiration 云函数独立管理（inspirations 集合）
      // if (td.inspirations) { ... }
      // workers/bookkeepingRecords 已拆分到独立集合，不通过 user_data 合并
      // if (td.workers) { ... }
      // if (td.bookkeepingRecords) { ... }

      // 对象类字段：递归合并（双方子键都保留）
      if (td.subStageStatus) {
        var localStatus = wx.getStorageSync(type + "_subStageStatus") || {};
        wx.setStorageSync(type + "_subStageStatus", deepMergeObj(localStatus, td.subStageStatus));
      }
      if (td.subStageUpdatedAt) {
        var localUpdatedDeep = wx.getStorageSync(type + "_subStageUpdatedAt") || {};
        wx.setStorageSync(type + "_subStageUpdatedAt", deepMergeObj(localUpdatedDeep, td.subStageUpdatedAt));
      }
      // checkResults/checklistResults/checklistCustom 已拆分到 checklist 云函数独立集合，不通过 user_data 合并
      // if (td.checkResults) { ... }
      // if (td.checklistResults) { ... }
      // if (td.checklistCustom) { ... }

      // 标量类字段：云端优先
      if (td.budgetData) {
        wx.setStorageSync(type + "_budgetData", td.budgetData);
      }
      // latestReport/bookkeepingSummary 已拆分到独立集合，不通过 user_data 合并
      // if (td.latestReport) { ... }
      // if (td.bookkeepingSummary) { ... }

      // 自定义子阶段：合并（双方都保留）
      if (td.customSubs) {
        var localCustomSubs = wx.getStorageSync(type + "_custom_subs") || [];
        wx.setStorageSync(type + "_custom_subs", mergeArrayById(localCustomSubs, td.customSubs));
      }
    }

    // ===== 全局业务数据（跨类型共享）=====
    if (globalBusinessData.todoCheckStatus) {
      var localTodoCheck = wx.getStorageSync("todoCheckStatus") || {};
      wx.setStorageSync("todoCheckStatus", deepMergeObj(localTodoCheck, globalBusinessData.todoCheckStatus));
    }
    if (globalBusinessData.almanacFamilyMembers) {
      var localFamily = wx.getStorageSync("almanac_family_members") || [];
      wx.setStorageSync("almanac_family_members", mergeArrayById(localFamily, globalBusinessData.almanacFamilyMembers));
    }

    console.log("云端数据已合并到本地（pull-merge-push）");
  },

  // 检查并重试待同步的数据（onLaunch/onShow 调用）
  // 指数退避：1s, 2s, 4s（最多 3 次）
  retryPendingSync: function () {
    var self = this;
    var pending = wx.getStorageSync("_pending_sync");
    if (!pending) return;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return;
    if (self.globalData.cloudAvailable === false) return;

    var elapsed = Date.now() - pending;
    // 距离上次失败至少 30s 才重试，避免短时间风暴
    if (elapsed < 30000) return;

    var retryCount = wx.getStorageSync("_pending_sync_retry") || 0;
    if (retryCount >= 3) {
      // 超过 3 次仍失败，保留标记等下次手动触发（如用户再次操作）
      console.log("[retryPendingSync] 已达最大重试次数，等待下次操作触发");
      return;
    }

    console.log("[retryPendingSync] 第 " + (retryCount + 1) + " 次重试待同步数据");
    wx.setStorageSync("_pending_sync_retry", retryCount + 1);

    self.pushAllToCloud().then(function (res) {
      if (res && res.code === 0) {
        wx.removeStorageSync("_pending_sync_retry");
        console.log("[retryPendingSync] 重试成功");
      }
    });
  },

  // 收集本地所有数据
  collectAllLocalData: function () {
    var globalData = {
      decoration_type: wx.getStorageSync("decoration_type") || "",
      currentStageIndex: wx.getStorageSync("currentStageIndex") || 0,
      currentSubIndex: wx.getStorageSync("currentSubIndex") || 0,
      progress_start_date: wx.getStorageSync("progress_start_date") || "",
      prep_completed_items: wx.getStorageSync("prep_completed_items") || [],
      sf_completed_items: wx.getStorageSync("sf_completed_items") || [],
      sf_custom_items: wx.getStorageSync("sf_custom_items") || {}
    };

    var typeData = {};
    var types = ["rough", "second", "partial", "luxury"];

    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = {};

      var completedSubs = wx.getStorageSync(type + "_completedSubs");
      if (completedSubs) td.completedSubs = completedSubs;

      // 收集新模型子阶段状态
      var subStageStatus = wx.getStorageSync(type + "_subStageStatus");
      if (subStageStatus) td.subStageStatus = subStageStatus;

      // 收集子阶段修改时间戳（家庭组按最新修改合并）
      var subStageUpdatedAt = wx.getStorageSync(type + "_subStageUpdatedAt");
      if (subStageUpdatedAt) td.subStageUpdatedAt = subStageUpdatedAt;

      // 收集自定义子阶段
      var customSubs = wx.getStorageSync(type + "_custom_subs");
      if (customSubs) td.customSubs = customSubs;

      var budgetData = wx.getStorageSync(type + "_budgetData");
      if (budgetData) td.budgetData = budgetData;

      // 以下字段已拆分到独立集合，不通过 user_data 同步：
      // - checkResults/checklistResults/checklistCustom/latestReport → checklist 云函数
      // - bookkeepingRecords/bookkeepingSummary → bookkeeping 云函数
      // - workers → worker 云函数
      // - inspirations → inspiration 云函数
      // 避免 user_data 单文档过大导致云函数响应超 1MB

      if (Object.keys(td).length > 0) {
        typeData[type] = td;
      }
    }

    // 全局业务数据（跨装修类型共享，不按 type 分类）
    var globalBusinessData = {};
    var todoCheckStatus = wx.getStorageSync("todoCheckStatus");
    if (todoCheckStatus) globalBusinessData.todoCheckStatus = todoCheckStatus;

    var almanacFamilyMembers = wx.getStorageSync("almanac_family_members");
    if (almanacFamilyMembers) globalBusinessData.almanacFamilyMembers = almanacFamilyMembers;

    return {
      globalData: globalData,
      typeData: typeData,
      globalBusinessData: globalBusinessData
    };
  },

  // 方案R：收集本地进度数据（globalData + typeData.{completedSubs, subStageStatus, customSubs}）
  collectProgressData: function () {
    var globalData = {
      decoration_type: wx.getStorageSync("decoration_type") || "",
      currentStageIndex: wx.getStorageSync("currentStageIndex") || 0,
      currentSubIndex: wx.getStorageSync("currentSubIndex") || 0,
      progress_start_date: wx.getStorageSync("progress_start_date") || "",
      prep_completed_items: wx.getStorageSync("prep_completed_items") || [],
      sf_completed_items: wx.getStorageSync("sf_completed_items") || [],
      sf_custom_items: wx.getStorageSync("sf_custom_items") || {}
    };
    var typeData = {};
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var td = {};
      var completedSubs = wx.getStorageSync(type + "_completedSubs");
      if (completedSubs) td.completedSubs = completedSubs;
      var subStageStatus = wx.getStorageSync(type + "_subStageStatus");
      if (subStageStatus) td.subStageStatus = subStageStatus;
      var subStageUpdatedAt = wx.getStorageSync(type + "_subStageUpdatedAt");
      if (subStageUpdatedAt) td.subStageUpdatedAt = subStageUpdatedAt;
      var customSubs = wx.getStorageSync(type + "_custom_subs");
      if (customSubs) td.customSubs = customSubs;
      if (Object.keys(td).length > 0) typeData[type] = td;
    }
    return { globalData: globalData, typeData: typeData };
  },

  // 方案R：收集本地预算数据（typeData.{budgetData}）
  collectBudgetData: function () {
    var typeData = {};
    var types = ["rough", "second", "partial", "luxury"];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var budgetData = wx.getStorageSync(type + "_budgetData");
      if (budgetData) {
        typeData[type] = { budgetData: budgetData };
      }
    }
    return { typeData: typeData };
  },

  // 方案R：收集本地杂项数据（todoCheckStatus + almanacFamilyMembers）
  collectMiscData: function () {
    var data = {};
    var todoCheckStatus = wx.getStorageSync("todoCheckStatus");
    if (todoCheckStatus) data.todoCheckStatus = todoCheckStatus;
    var almanacFamilyMembers = wx.getStorageSync("almanac_family_members");
    if (almanacFamilyMembers) data.almanacFamilyMembers = almanacFamilyMembers;
    return data;
  },

  // 同步进度数据到云端（兼容旧调用，内部改为全量推送）
  syncProgressToCloud: function () {
    this.pushAllToCloud();
  },

  callCloudFunction: function (name, data, opts) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (!wx.cloud || self.globalData.cloudAvailable === false) {
        reject({ errMsg: "云开发不可用" });
        return;
      }
      var callOpts = { name: name, data: data };
      // 支持调用方传 timeout（毫秒），默认不传走微信内置 3s
      if (opts && opts.timeout) {
        callOpts.timeout = opts.timeout;
      }
      callOpts.success = function (res) {
        if (res.result) {
          resolve(res.result);
        } else {
          reject({ errMsg: "云函数返回为空" });
        }
      };
      callOpts.fail = function (err) {
        console.error("云函数调用失败:", name, err);
        reject(err);
      };
      wx.cloud.callFunction(callOpts);
    });
  },

  // 功能未上线统一提示（用于审核期间隐藏的功能入口）
  showFeatureComingSoon: function (title, content) {
    wx.showModal({
      title: title || '功能即将上线',
      content: content || '该功能正在升级中，敬请期待后续版本上线~',
      showCancel: false,
      confirmText: '期待中',
      confirmColor: '#C2410C'
    });
  },

  // 批量检测云存储图片内容安全（公开场景必接）
  // fileIDs: 已上传到云存储的图片fileID数组
  // 返回 Promise: 全部通过 resolve(true)；任一不通过 resolve(false) 并自动清理已上传文件
  // 实现说明：单次云函数调用批量检测（action=checkImages），避免 N 张图触发 N 次云函数
  //          导致 3 秒超时叠加（-504003 FUNCTIONS_TIME_LIMIT_EXCEEDED）
  checkImagesContent: function (fileIDs) {
    var self = this;
    if (!fileIDs || fileIDs.length === 0) {
      return Promise.resolve(true);
    }
    var openid = self.globalData.openid;
    // 无openid或开发环境直接放行
    if (!openid || openid === 'local_dev_user' || self.globalData.cloudAvailable === false) {
      return Promise.resolve(true);
    }

    // 过滤出 cloud:// 前缀的有效 fileID（本地路径跳过检测）
    var cloudFileIDs = fileIDs.filter(function (id) {
      return id && id.indexOf('cloud://') === 0;
    });
    if (cloudFileIDs.length === 0) {
      return Promise.resolve(true);
    }

    // 单次云函数调用批量检测所有图片
    return self.callCloudFunction('contentCheck', {
      action: 'checkImages',
      fileIDs: cloudFileIDs
    }).then(function (res) {
      if (res && res.code === 1) {
        // 检测未通过，清理所有已上传图片
        self.deleteCloudFiles(cloudFileIDs);
        return false;
      }
      return true;
    }).catch(function () {
      // 检测服务异常（含超时）时放行，避免阻塞用户
      // 注：云函数内部已对单张异常做放行，这里兜底整体异常
      return true;
    });
  },

  // 批量删除云存储文件（内容安全未通过或异常时清理）
  deleteCloudFiles: function (fileIDs) {
    if (!fileIDs || fileIDs.length === 0) return;
    var cloudList = fileIDs.filter(function (id) {
      return id && id.indexOf('cloud://') === 0;
    });
    if (cloudList.length === 0) return;
    wx.cloud.deleteFile({ fileList: cloudList }).catch(function () {});
  },

  globalData: {
    openid: null,
    isNew: false,
    userInfo: null,
    cloudAvailable: true,
    // 跨页传递吐槽筛选条件：{ stage: '阶段名', subStage: '子阶段名' }
    tucaoFilter: null,
    // 吐槽功能开关：审核通过后改为 true 即可恢复所有吐槽入口与发表功能
    // 关闭时(false)：3 处入口弹友好提示不跳转；发帖 FAB、发表吐槽/提交吐槽按钮均隐藏；submit 提交被防御拦截
    // 恢复时还需同步修改：app.json 的 tabBar.list、custom-tab-bar/index.js 的 list、mine/index.js 的 selected 索引
    tucaoEnabled: true,
    // V1.14：家庭共享字段（懒加载，login 时从云端拉取）
    family_id: "",
    family_role: "",
    family_joined_at: 0,
    // 手机号授权状态（从本地存储恢复，login 时从云端同步）
    isPhoneAuthorized: false,
    maskedPhone: ""
  },
});
