var stageMigration = require('./data/stageMigration.js');

// 方案2 工具函数：数组按 _id/id 去重合并（与 sync 云函数 mergeArrayById 保持一致）
// 用于 mergeCloudToLocalDeep 中多端数据合并（A 端记账 + B 端记账都保留）
function mergeArrayById(targetArr, sourceArr) {
  if (!targetArr || !targetArr.length) return sourceArr || [];
  if (!sourceArr || !sourceArr.length) return targetArr;
  var merged = [];
  var idMap = {};
  for (var i = 0; i < targetArr.length; i++) {
    var id = targetArr[i]._id || targetArr[i].id || ('__idx_' + i);
    merged.push(targetArr[i]);
    idMap[id] = merged.length - 1;
  }
  for (var j = 0; j < sourceArr.length; j++) {
    var sid = sourceArr[j]._id || sourceArr[j].id;
    if (sid && idMap[sid] !== undefined) {
      merged[idMap[sid]] = deepMergeObj(merged[idMap[sid]], sourceArr[j]);
    } else {
      merged.push(sourceArr[j]);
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

App({
  onLaunch: function () {
    // stage_id 全局唯一化本地数据迁移（幂等，按 STAGES_VERSION 标记触发）
    // 云端数据回写由 pullCloudData→applyCloudDataToLocal 内的二次迁移处理
    try {
      stageMigration.runLocalMigration();
    } catch (e) {
      console.error('[stageMigration] 本地迁移异常', e);
    }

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
      // 方案1：回前台时主动拉取云端最新数据，让多端变更尽快同步到本地
      // 避免用户基于旧数据操作导致多端冲突丢数据
      this.pullCloudData();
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
          console.log("登录成功，openid:", res.result.openid);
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

  pullCloudData: function () {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return Promise.resolve();

    var localHasData = !!wx.getStorageSync("decoration_type");

    // 关键修复：pull 前先推送本地数据，确保本地最新数据已上行
    // 避免 pull 覆盖本地未同步的新数据（启动竞态、后台被杀场景）
    var prePushPromise = Promise.resolve();
    if (localHasData) {
      prePushPromise = self.pushAllToCloud().catch(function(err) {
        console.log('[pullCloudData] 预推送失败，继续 pull', err);
        return null;
      });
    }

    return prePushPromise.then(function() {
      return self.callCloudFunction("sync", { action: "pullAll" });
    }).then(function (res) {
      if (res.code !== 0 || !res.data) {
        if (localHasData) {
          console.log("云端无数据，本地数据已推送");
        }
        return;
      }

      var cloudDoc = res.data;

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
      if (td.customSubs) {
        wx.setStorageSync(type + "_custom_subs", td.customSubs);
      }
      if (td.checkResults) {
        wx.setStorageSync(type + "_checkResults", td.checkResults);
      }
      if (td.checklistResults) {
        var trades = Object.keys(td.checklistResults);
        for (var j = 0; j < trades.length; j++) {
          wx.setStorageSync(type + "_checklist_results_" + trades[j], td.checklistResults[trades[j]]);
        }
      }
      if (td.checklistCustom) {
        var customTrades = Object.keys(td.checklistCustom);
        for (var k = 0; k < customTrades.length; k++) {
          wx.setStorageSync(type + "_checklist_custom_" + customTrades[k], td.checklistCustom[customTrades[k]]);
        }
      }
      if (td.latestReport) {
        wx.setStorageSync(type + "_latest_report", td.latestReport);
      }
      if (td.bookkeepingRecords) {
        wx.setStorageSync(type + "_bookkeepingRecords", td.bookkeepingRecords);
      }
      if (td.bookkeepingSummary) {
        wx.setStorageSync(type + "_bookkeepingSummary", td.bookkeepingSummary);
      }
      if (td.budgetData) {
        wx.setStorageSync(type + "_budgetData", td.budgetData);
      }
      if (td.workers) {
        wx.setStorageSync(type + "_workers", typeof td.workers === "string" ? td.workers : JSON.stringify(td.workers));
      }
      if (td.inspirations) {
        wx.setStorageSync(type + "_inspirations", typeof td.inspirations === "string" ? td.inspirations : JSON.stringify(td.inspirations));
      }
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

  // 收集本地所有数据并推送到云端
  // 方案2：pull-merge-push（彻底解决多端同步冲突）
  // 流程：1.先 pull 云端最新 → 2.云端合并到本地(标量云端优先/数组合并) → 3.push 合并后的数据
  // 解决场景：A 端改进度后，B 端未拉取就操作记账，旧 pushAll 会让 B 的旧进度覆盖 A 的新进度
  pushAllToCloud: function () {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return Promise.resolve();
    if (self.globalData.cloudAvailable === false) return Promise.resolve();

    // 方案2：pull-merge-push（彻底解决多端同步冲突）
    // 第1步：先 pull 云端最新数据（失败时降级为直接 push，保证本地数据能推上去）
    return self.callCloudFunction("sync", { action: "pullAll" }).then(function (pullRes) {
      // 第2步：云端有数据时，合并到本地（云端优先，避免本地旧标量覆盖云端新值）
      if (pullRes && pullRes.code === 0 && pullRes.data) {
        self.mergeCloudToLocalDeep(pullRes.data);
      }
      return null; // 继续 push
    }).catch(function (pullErr) {
      // pullAll 失败（如响应超限）：降级处理，跳过 merge，直接 push
      // 这样保证本地数据能推到云端，不至于两端各自独立
      console.log("[pushAllToCloud] pullAll 失败，降级为直接 push", pullErr && pullErr.errMsg ? pullErr.errMsg : pullErr);
      return null;
    }).then(function () {
      // 第3步：收集本地数据，push 到云端
      var data = self.collectAllLocalData();
      return self.callCloudFunction("sync", {
        action: "pushAll",
        data: data
      });
    }).then(function (res) {
      if (res && res.code === 0) {
        wx.setStorageSync("_last_cloud_sync", Date.now());
        wx.removeStorageSync("_pending_sync");
        console.log("全量数据已同步到云端（pull-merge-push）");
      } else {
        // 云函数返回非 0：标记待重试
        wx.setStorageSync("_pending_sync", Date.now());
        console.log("全量数据同步返回异常，标记待重试", res);
      }
      return res;
    }).catch(function (err) {
      console.log("全量数据同步失败，标记待重试", err);
      wx.setStorageSync("_pending_sync", Date.now());
      return null;
    });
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
      if (td.bookkeepingRecords) {
        var localRecords = wx.getStorageSync(type + "_bookkeepingRecords") || [];
        wx.setStorageSync(type + "_bookkeepingRecords", mergeArrayById(localRecords, td.bookkeepingRecords));
      }
      if (td.workers) {
        var localWorkers = wx.getStorageSync(type + "_workers");
        var localWorkersArr = localWorkers;
        if (typeof localWorkers === "string") {
          try { localWorkersArr = JSON.parse(localWorkers); } catch (e) { localWorkersArr = []; }
        }
        var mergedWorkers = mergeArrayById(localWorkersArr || [], td.workers);
        wx.setStorageSync(type + "_workers", JSON.stringify(mergedWorkers));
      }
      if (td.inspirations) {
        var localInsp = wx.getStorageSync(type + "_inspirations");
        var localInspArr = localInsp;
        if (typeof localInsp === "string") {
          try { localInspArr = JSON.parse(localInsp); } catch (e) { localInspArr = []; }
        }
        var mergedInsp = mergeArrayById(localInspArr || [], td.inspirations);
        wx.setStorageSync(type + "_inspirations", JSON.stringify(mergedInsp));
      }

      // 对象类字段：递归合并（双方子键都保留）
      if (td.subStageStatus) {
        var localStatus = wx.getStorageSync(type + "_subStageStatus") || {};
        wx.setStorageSync(type + "_subStageStatus", deepMergeObj(localStatus, td.subStageStatus));
      }
      if (td.checkResults) {
        var localCheck = wx.getStorageSync(type + "_checkResults") || {};
        wx.setStorageSync(type + "_checkResults", deepMergeObj(localCheck, td.checkResults));
      }
      if (td.checklistResults) {
        var localChecklist = wx.getStorageSync(type + "_checklist_results_") || {};
        var mergedChecklist = deepMergeObj(localChecklist, td.checklistResults);
        // 按工种拆分存储
        var trades = Object.keys(mergedChecklist);
        for (var j = 0; j < trades.length; j++) {
          wx.setStorageSync(type + "_checklist_results_" + trades[j], mergedChecklist[trades[j]]);
        }
      }
      if (td.checklistCustom) {
        var localCustom = wx.getStorageSync(type + "_checklist_custom_") || {};
        var mergedCustom = deepMergeObj(localCustom, td.checklistCustom);
        var customTrades = Object.keys(mergedCustom);
        for (var k = 0; k < customTrades.length; k++) {
          wx.setStorageSync(type + "_checklist_custom_" + customTrades[k], mergedCustom[customTrades[k]]);
        }
      }

      // 标量类字段：云端优先
      if (td.latestReport) {
        wx.setStorageSync(type + "_latest_report", td.latestReport);
      }
      if (td.bookkeepingSummary) {
        wx.setStorageSync(type + "_bookkeepingSummary", td.bookkeepingSummary);
      }
      if (td.budgetData) {
        wx.setStorageSync(type + "_budgetData", td.budgetData);
      }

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

      // 收集自定义子阶段
      var customSubs = wx.getStorageSync(type + "_custom_subs");
      if (customSubs) td.customSubs = customSubs;

      var checkResults = wx.getStorageSync(type + "_checkResults");
      if (checkResults) td.checkResults = checkResults;

      // 收集各工种的验收结果
      var trades = ["水电", "防水", "瓦工", "木工", "油漆", "安装", "拆改", "保洁", "通风", "软装", "局部拆除", "成品保护", "原有设施评估", "墙面翻新", "灯具更换", "卫浴更换", "家具选购"];
      var checklistResults = {};
      var hasChecklist = false;
      for (var j = 0; j < trades.length; j++) {
        var cr = wx.getStorageSync(type + "_checklist_results_" + trades[j]);
        if (cr) {
          checklistResults[trades[j]] = cr;
          hasChecklist = true;
        }
      }
      if (hasChecklist) td.checklistResults = checklistResults;

      // 自定义验收项（按工种存储，跨设备同步）
      var checklistCustom = {};
      var hasCustom = false;
      for (var j2 = 0; j2 < trades.length; j2++) {
        var cu = wx.getStorageSync(type + "_checklist_custom_" + trades[j2]);
        if (cu) {
          checklistCustom[trades[j2]] = cu;
          hasCustom = true;
        }
      }
      if (hasCustom) td.checklistCustom = checklistCustom;

      var latestReport = wx.getStorageSync(type + "_latest_report");
      if (latestReport) td.latestReport = latestReport;

      var bookkeepingRecords = wx.getStorageSync(type + "_bookkeepingRecords");
      if (bookkeepingRecords) td.bookkeepingRecords = bookkeepingRecords;

      var bookkeepingSummary = wx.getStorageSync(type + "_bookkeepingSummary");
      if (bookkeepingSummary) td.bookkeepingSummary = bookkeepingSummary;

      var budgetData = wx.getStorageSync(type + "_budgetData");
      if (budgetData) td.budgetData = budgetData;

      var workers = wx.getStorageSync(type + "_workers");
      if (workers) {
        try {
          td.workers = typeof workers === "string" ? JSON.parse(workers) : workers;
        } catch (e) {
          td.workers = workers;
        }
      }

      var inspirations = wx.getStorageSync(type + "_inspirations");
      if (inspirations) {
        try {
          td.inspirations = typeof inspirations === "string" ? JSON.parse(inspirations) : inspirations;
        } catch (e) {
          td.inspirations = inspirations;
        }
      }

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

  // 同步进度数据到云端（兼容旧调用，内部改为全量推送）
  syncProgressToCloud: function () {
    this.pushAllToCloud();
  },

  callCloudFunction: function (name, data) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (!wx.cloud || self.globalData.cloudAvailable === false) {
        reject({ errMsg: "云开发不可用" });
        return;
      }
      wx.cloud.callFunction({
        name: name,
        data: data,
        success: function (res) {
          if (res.result) {
            resolve(res.result);
          } else {
            reject({ errMsg: "云函数返回为空" });
          }
        },
        fail: function (err) {
          console.error("云函数调用失败:", name, err);
          reject(err);
        },
      });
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
    // 吐槽功能开关：审核通过后改为 true 即可恢复所有吐槽入口
    // 恢复时还需同步修改：app.json 的 tabBar.list、custom-tab-bar/index.js 的 list、mine/index.js 的 selected 索引
    tucaoEnabled: false
  },
});
