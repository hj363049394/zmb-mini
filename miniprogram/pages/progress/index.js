var stagesData = require('../../data/stages.js');
var todoStore = require('../../data/todoStore.js');
var subStageDetails = require('../../data/subStageDetails.js');
var phoneAuth = require('../../utils/phone-auth.js');

Page({
  data: {
    decorationType: '',
    typeName: '',
    // 新数据模型：每个子阶段独立状态
    subStageStatus: {},
    // 展示用
    timelineStages: [],
    // 状态统计
    progressPercent: 0,
    progressNodes: [],
    totalSubCount: 0,
    completedSubCount: 0,
    inProgressSubCount: 0,
    currentDay: 1,
    // 是否已开工（用于显示统计行标签）
    hasStarted: false,
    // 开工日期与今天（用于统计行点击编辑）
    startDate: '',
    todayStr: '',
    // 阶段展开状态：{ stageId: true/false }
    expandedStages: {},
    // V1.10 计划中：进行中子阶段卡片（进度页最多展示2个）
    inProgressSubStages: [],
    inProgressTotal: 0,
    planExpanded: false,
    planBarText: '',
    // V1.17 采购清单入口
    shopDoneCount: 0,
    shopTotalCount: 0,
    shopAllDone: false,
    // V1.10 业主行动清单：轻量入口（最紧迫3条 pending）
    todoMiniList: [],
    todoDoneCount: 0,
    todoTotalCount: 0,
    todoCollapsed: true,
    // V1.10 今日已完成（基于 completed_at >= 今天0点）
    todayDoneCount: 0,
    todayDoneVisible: false,
    todayDoneList: [],
    // V1.14 家庭共享状态
    familyShared: false
  },

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type');
    if (!type) {
      // 延迟重定向，避免在页面创建过程中同步发起路由导致 adapter page not exists 错误
      setTimeout(function() {
        wx.redirectTo({ url: '/pages/type-select/index' });
      }, 0);
      return;
    }
    this.initProgress(type);
  },

  onShow: function() {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    // V1.14：刷新家庭共享状态
    this.setData({ familyShared: !!getApp().globalData.family_id });
    var type = wx.getStorageSync('decoration_type');
    if (type) {
      this.initProgress(type);
    }
    // V1.10 加载待办清单轻量入口（本地立即显示，云端异步刷新）
    this.loadTodoMini();
    // 消费待触发手机号授权场景队列（由 bookkeeping/add.js、budget/set.js 在 navigateBack 前入队）
    this._consumePendingPhoneAuthScenes();
    var that = this;
    // 清理上一次未执行的延时，避免页面切换后回调到已销毁的 webview
    if (this._cloudLoadTimer) {
      clearTimeout(this._cloudLoadTimer);
    }
    this._cloudLoadTimer = setTimeout(function() {
      that._cloudLoadTimer = null;
      if (!that._isUnloaded) {
        that.loadCloudProgress();
        that.loadTodoMini();
      }
    }, 1000);
    // V1.10 为已进行中但尚未生成系统待办的子阶段补生成（迁移历史数据）
    this._backfillSystemTodos();

    // 修复清除缓存后进度丢失问题：
    // 若本地 subStageStatus 为空，主动从 user_data 集合拉取云端数据
    // （pullCloudData 异步执行，可能在页面渲染后才完成，这里补一次主动拉取）
    this.ensureCloudDataLoaded();
  },

  // 消费待触发手机号授权场景队列
  // 由 bookkeeping/add.js（A1/B1）、budget/set.js（B4）在 navigateBack 前入队
  // 延迟到主页 onShow 触发，避免弹窗被 navigateBack 销毁（A1 永久浪费 / B4 反复闪烁）
  _consumePendingPhoneAuthScenes: function() {
    var app = getApp();
    var scenes = app.globalData._pendingPhoneAuthScenes;
    if (!scenes || !scenes.length) return;
    // 清空队列（避免重复消费）
    app.globalData._pendingPhoneAuthScenes = [];
    var self = this;
    // 延迟 300ms 触发，避免与 onShow 中的 setData 竞争渲染
    setTimeout(function() {
      if (self._isUnloaded) return;
      // 按入队顺序逐个触发（checkAndShow 内部会处理已授权/冷却/已触发等跳过逻辑）
      // 同一时刻仅展示一个弹窗（modal.show 已有 showModal 守卫，第二个会返回 false）
      for (var i = 0; i < scenes.length; i++) {
        var item = scenes[i];
        var shown = phoneAuth.checkAndShow(self, item.sceneKey, item.sceneData || {});
        if (shown) break; // 已展示弹窗，剩余场景等下次 onShow 或用户关闭后再触发
      }
    }, 300);
  },

  // 主动从云端 user_data 集合拉取数据，用于清除缓存后恢复进度
  // P1-B 修复：本地有数据时也需定期拉取云端最新（超过 30 分钟强制刷新）
  ensureCloudDataLoaded: function() {
    var that = this;
    var type = wx.getStorageSync('decoration_type');
    if (!type) return;
    var prefix = (type || 'rough') + '_';
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;

    // P1-B: 本地有数据时检查上次同步时间，超过 30 分钟强制拉取
    if (localHasNewModel) {
      var lastSync = wx.getStorageSync('_last_cloud_sync') || 0;
      var elapsed = Date.now() - lastSync;
      if (elapsed < 30 * 60 * 1000) return; // 30 分钟内已同步，跳过
      console.log('[ensureCloudDataLoaded] 距上次同步超 30 分钟，强制拉取云端最新');
    }

    var app = getApp();
    var openid = app.globalData.openid;

    // login 尚未完成：注册一次性回调，login 完成后再拉取
    if (!openid) {
      console.log('[ensureCloudDataLoaded] 等待 login 完成后再拉取云端数据');
      app.addLoginCallback(function() {
        if (that._isUnloaded) return;
        // loginCallback 触发时 pullCloudData 已经开始执行，这里延迟 800ms 再兜底拉取
        setTimeout(function() {
          if (that._isUnloaded) return;
          that.doPullCloudData();
        }, 800);
      });
      return;
    }
    if (openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;

    that.doPullCloudData();
  },

  // 实际执行云端数据拉取
  doPullCloudData: function() {
    var that = this;
    var app = getApp();
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    // 再次检查本地是否已有数据（可能在等待 login 期间 pullCloudData 已写入）
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;
    if (localHasNewModel) {
      that.initProgress(type);
      return;
    }

    console.log('[doPullCloudData] 本地无进度数据，主动从云端拉取');
    // 方案R：进度页只需要 progress 数据，只调 pullProgress（避免 pullAll 聚合超限）
    app.callCloudFunction('sync', { action: 'pullProgress' }).then(function(res) {
      if (that._isUnloaded) return;
      if (res && res.code === 0 && res.data) {
        // 构造兼容的 cloudDoc 格式（progress 数据 + 空的 budget/misc）
        var cloudDoc = {
          globalData: res.data.globalData || {},
          typeData: res.data.typeData || {},
          globalBusinessData: {}
        };
        app.applyCloudDataToLocal(cloudDoc);
        var newType = wx.getStorageSync('decoration_type') || type;
        that.initProgress(newType);
        console.log('[doPullCloudData] 云端数据已加载，重新渲染进度');
      }
    }).catch(function(err) {
      console.log('[doPullCloudData] 拉取失败', err);
    });
  },

  // 历史数据迁移：为所有 completed + in_progress 子阶段补生成系统待办（next_prepare）
  // 规则：待办详情页全量展示所有子阶段的 next_prepare，故 completed + in_progress 都需补生成
  // pending 子阶段不生成（还没开始，不需要提前准备）
  // 按 category 检查 next_prepare 是否缺失，缺则补，generate 内部按 title 去重，幂等安全
  _backfillSystemTodos: function() {
    var subStageStatus = this.data.subStageStatus;
    if (!subStageStatus) return;
    var stages = stagesData.getStages(this.data.decorationType || 'rough');

    // 收集所有 completed + in_progress 子阶段
    var toBackfill = [];
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      var subs = stage.sub_stages || [];
      for (var sj = 0; sj < subs.length; sj++) {
        var sub = subs[sj];
        var st = subStageStatus[sub.id] || 'pending';
        if (st === 'completed' || st === 'in_progress') {
          var details = subStageDetails[sub.id];
          if (details && details.next_prepare && details.next_prepare.length > 0) {
            toBackfill.push({
              stage_id: stage.id,
              stage_name: stage.name,
              sub_id: sub.id,
              sub_name: sub.name,
              details: details
            });
          }
        }
      }
    }

    if (toBackfill.length === 0) return;

    // 检查本地待办，按 (sub_stage_id + category) 维度找出缺失项
    var localTodos = todoStore.getLocalTodos();
    var existingMap = {};  // key: subId + '|' + category
    localTodos.forEach(function(t) {
      if (t.type === 'system' && t.sub_stage_id && t.category) {
        existingMap[t.sub_stage_id + '|' + t.category] = true;
      }
    });

    var that = this;
    var tasks = [];  // 待生成的子任务
    toBackfill.forEach(function(item) {
      var hasNextPrepare = existingMap[item.sub_id + '|next_prepare'];
      if (!hasNextPrepare) {
        tasks.push({ item: item });
      }
    });

    if (tasks.length === 0) return;

    var pending = tasks.length;
    tasks.forEach(function(task) {
      var item = task.item;
      // 只生成 next_prepare，generate 会按 title 去重，已有的不会重复生成
      todoStore.generateSystemTodos({
        stage_id: item.stage_id,
        sub_stage_id: item.sub_id,
        stage_name: item.stage_name,
        sub_stage_name: item.sub_name,
        next_prepare: item.details.next_prepare
      }, function(res) {
        pending--;
        if (pending <= 0 && !that._isUnloaded) {
          that.loadTodoMini();
        }
      });
    });
  },

  onUnload: function() {
    this._isUnloaded = true;
    if (this._cloudLoadTimer) {
      clearTimeout(this._cloudLoadTimer);
      this._cloudLoadTimer = null;
    }
  },

  /**
   * 获取存储key前缀（按装修类型隔离）
   */
  _getPrefix: function(type) {
    return (type || wx.getStorageSync('decoration_type') || 'rough') + '_';
  },

  /**
   * 数据迁移：旧模型(single pointer) → 新模型(subStageStatus map)
   */
  _migrateIfNeeded: function(type, stages) {
    var prefix = this._getPrefix(type);
    var existingStatus = wx.getStorageSync(prefix + 'subStageStatus');

    if (existingStatus && typeof existingStatus === 'object' && Object.keys(existingStatus).length > 0) {
      // 已有新模型数据，直接返回
      return existingStatus;
    }

    // 旧模型数据
    var oldStageIdx = wx.getStorageSync('currentStageIndex');
    var oldSubIdx = wx.getStorageSync('currentSubIndex');
    var oldCompletedSubs = wx.getStorageSync(prefix + 'completedSubs') || [];

    if (oldStageIdx === undefined || oldStageIdx === null || oldStageIdx === '') {
      // 没有任何进度数据，返回空 map（新用户）
      return {};
    }

    // 构建新模型
    var statusMap = {};
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      for (var subi = 0; subi < stage.sub_stages.length; subi++) {
        var subId = stage.sub_stages[subi].id;
        if (si < oldStageIdx) {
          statusMap[subId] = 'completed';
        } else if (si === oldStageIdx) {
          if (subi < oldSubIdx) {
            statusMap[subId] = 'completed';
          } else if (subi === oldSubIdx) {
            statusMap[subId] = 'in_progress';
          } else {
            statusMap[subId] = 'pending';
          }
        } else {
          // 如果在旧completedSubs中，标记为completed
          if (oldCompletedSubs.indexOf(subId) !== -1) {
            statusMap[subId] = 'completed';
          } else {
            statusMap[subId] = 'pending';
          }
        }
      }
    }

    // 保存新模型
    wx.setStorageSync(prefix + 'subStageStatus', statusMap);
    getApp().pushAllToCloud();
    return statusMap;
  },

  initProgress: function(type) {
    var stages = stagesData.getStages(type, true);  // 包含自定义子阶段
    var typeItem = stagesData.types.find(function(t) { return t.id === type; });

    // 迁移或加载状态数据
    var subStageStatus = this._migrateIfNeeded(type, stages);

    // V1.9 方案C：统一时间线视图，不再区分前期准备独立页
    // 是否已开工：任何子阶段已开始（in_progress 或 completed）即视为已开工
    var hasStarted = false;
    var allSubIds = [];
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        allSubIds.push(sub.id);
        if (subStageStatus[sub.id] === 'in_progress' || subStageStatus[sub.id] === 'completed') {
          hasStarted = true;
        }
      });
    });

    // 计算统计数据
    var totalSubCount = 0;
    var completedSubCount = 0;
    var inProgressSubCount = 0;
    allSubIds.forEach(function(id) {
      totalSubCount++;
      if (subStageStatus[id] === 'completed') completedSubCount++;
      if (subStageStatus[id] === 'in_progress') inProgressSubCount++;
    });
    var progressPercent = totalSubCount > 0 ? Math.round(completedSubCount / totalSubCount * 100) : 0;

    // 构建进度条阶段节点数据（用于条形进度条上的阶段标记）
    var progressNodes = [];
    var accumulatedSubs = 0;
    for (var si = 0; si < stages.length; si++) {
      var stageSubCount = stages[si].sub_stages.length;
      var nodePosition = totalSubCount > 0 ? Math.round(accumulatedSubs / totalSubCount * 100) : 0;
      // 判断节点状态：done=已完成、current=进行中、pending=待开始
      var nodeStatus = 'pending';
      var stageHasCompleted = false;
      var stageHasInProgress = false;
      var stageAllCompleted = stageSubCount > 0;
      for (var sj = 0; sj < stages[si].sub_stages.length; sj++) {
        var ss = subStageStatus[stages[si].sub_stages[sj].id] || 'pending';
        if (ss === 'completed') stageHasCompleted = true;
        else stageAllCompleted = false;
        if (ss === 'in_progress') stageHasInProgress = true;
      }
      if (stageAllCompleted && stageSubCount > 0) nodeStatus = 'done';
      else if (stageHasInProgress || stageHasCompleted) nodeStatus = 'current';
      progressNodes.push({
        id: stages[si].id,
        name: stages[si].name,
        position: nodePosition,
        status: nodeStatus
      });
      accumulatedSubs += stageSubCount;
    }

    // 构建时间线展示数据
    var timelineStages = stages.map(function(stage) {
      var stageStatus = 'pending';
      var hasCompleted = false;
      var hasInProgress = false;
      var stageSubs = stage.sub_stages.map(function(sub) {
        var s = subStageStatus[sub.id] || 'pending';
        if (s === 'completed') hasCompleted = true;
        if (s === 'in_progress') hasInProgress = true;
        return {
          id: sub.id,
          name: sub.name,
          icon: sub.icon || '',
          status: s,
          isOptional: sub.isOptional || false,
          isCustom: sub.custom === true
        };
      });

      if (stageSubs.length > 0 && stageSubs.every(function(s) { return s.status === 'completed'; })) {
        stageStatus = 'done';
      } else if (hasInProgress || hasCompleted) {
        stageStatus = 'current';
      } else {
        stageStatus = 'pending';
      }

      return {
        id: stage.id,
        name: stage.name,
        icon: stage.icon || '',
        desc: stage.desc || '',
        status: stageStatus,
        hasInProgress: hasInProgress,
        subStages: stageSubs,
        estimatedDays: stage.estimatedDays || 0
      };
    });

    // 天数计算
    var startDate = wx.getStorageSync('progress_start_date');
    var currentDay = 1;
    if (startDate) {
      var start = new Date(startDate);
      var now = new Date();
      currentDay = Math.max(1, Math.ceil((now - start) / (1000 * 60 * 60 * 24)));
    }
    // 今天日期（YYYY-MM-DD），用于picker的end
    var nowDate = new Date();
    var todayStr = nowDate.getFullYear() + '-' +
      String(nowDate.getMonth() + 1).padStart(2, '0') + '-' +
      String(nowDate.getDate()).padStart(2, '0');

    // 智能默认展开：含 in_progress 子阶段的阶段展开，其他收起；仅首次初始化时设置
    var expandedStages = this.data.expandedStages || {};
    if (Object.keys(expandedStages).length === 0) {
      timelineStages.forEach(function(stage) {
        expandedStages[stage.id] = stage.hasInProgress;
      });
    }

    // V1.10 计划中：构建进行中子阶段卡片数据
    var inProgressSubStages = this._buildInProgressSubStages(stages, subStageStatus);
    // V1.17 采购清单入口数据（有效勾选 = shopping_checked + 软装已完成映射）
    var shopStats = this._buildShopStats();
    // V1.18 AI 助手入口（类目过审后 config/assistant.js ENABLED 改 true）
    var assistantEnabled = require('../../config/assistant.js').ENABLED;
    // V1.18.1 首次引导气泡：未使用过 AI 且展示不足 3 次时显示
    var aiUsed = wx.getStorageSync('ai_fab_used') === true;
    var aiTipCount = wx.getStorageSync('ai_fab_tip_count') || 0;
    var showAiTip = assistantEnabled && !aiUsed && aiTipCount < 3;
    if (showAiTip) wx.setStorageSync('ai_fab_tip_count', aiTipCount + 1);

    this.setData({
      decorationType: type,
      typeName: typeItem ? typeItem.name : '',
      subStageStatus: subStageStatus,
      timelineStages: timelineStages,
      progressPercent: progressPercent,
      progressNodes: progressNodes,
      totalSubCount: totalSubCount,
      completedSubCount: completedSubCount,
      inProgressSubCount: inProgressSubCount,
      currentDay: currentDay,
      hasStarted: hasStarted,
      startDate: startDate || '',
      todayStr: todayStr,
      expandedStages: expandedStages,
      inProgressSubStages: inProgressSubStages,
      inProgressTotal: this._inProgressTotal || 0,
      planBarText: this._planBarText(inProgressSubStages),
      shopDoneCount: shopStats.done,
      shopTotalCount: shopStats.total,
      shopAllDone: shopStats.total > 0 && shopStats.done >= shopStats.total,
      assistantEnabled: assistantEnabled,
      showAiTip: showAiTip
    });
  },

  // V1.17 采购清单统计：已买好类别数 / 总类别数（含自定义项计入总数）
  _buildShopStats: function () {
    var shoppingData = require('../../data/shoppingData.js');
    var total = Object.keys(shoppingData.categories).length;
    var checked = wx.getStorageSync('shopping_checked') || [];
    var sfDone = wx.getStorageSync('sf_completed_items') || [];
    var doneSet = {};
    checked.forEach(function (c) { doneSet[c] = true; });
    Object.keys(shoppingData.categories).forEach(function (name) {
      var sf = shoppingData.categories[name].sf;
      if (sf && sfDone.indexOf(sf) !== -1) doneSet[name] = true;
    });
    return { done: Object.keys(doneSet).length, total: total };
  },

  // V1.17 计划中单行文案：1 个进行中直接「阶段·子阶段」，多个「N 个并行施工」
  _planBarText: function (cards) {
    if (!cards.length) return '';
    if (cards.length === 1) {
      return cards[0].stageName + ' · ' + cards[0].subName + ' 施工中';
    }
    return cards[0].stageName + ' 等 ' + cards.length + ' 个并行施工中';
  },

  // V1.17 计划中状态条点击：单卡片直达详情；多卡片就地展开/收起
  onPlanBarTap: function () {
    if (this.data.inProgressTotal === 1) {
      var card = this.data.inProgressSubStages[0];
      this.goToDetail({ currentTarget: { dataset: { stageId: card.stageId, subId: card.subId } } });
      return;
    }
    this.setData({ planExpanded: !this.data.planExpanded });
  },

  // V1.17 采购清单入口：跳记账 Tab 并自动切到采购视图
  goToShopping: function () {
    wx.setStorageSync('bookkeeping_view_mode', 'shopping');
    wx.switchTab({ url: '/pages/bookkeeping/index' });
  },

  // V1.18 AI 助手入口
  goToAssistant: function () {
    // 使用过即不再显示引导气泡和呼吸光圈
    wx.setStorageSync('ai_fab_used', true);
    if (this.data.showAiTip) this.setData({ showAiTip: false });
    wx.navigateTo({ url: '/pages/assistant/index' });
  },

  // V1.18.1 引导气泡点「知道了」：本次关闭，最多再示 3 次
  onAiTipTap: function () {
    this.setData({ showAiTip: false });
  },

  // V1.10 构建"计划中"进行中子阶段卡片
  // V1.15 改为返回全部，wxml 根据 planExpanded 控制就地展开（前2个折叠，点击展开全部）
  _buildInProgressSubStages: function(stages, subStageStatus) {
    var cards = [];
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      var subs = stage.sub_stages || [];
      var stageTotal = subs.length;
      for (var sj = 0; sj < subs.length; sj++) {
        var sub = subs[sj];
        if (subStageStatus[sub.id] === 'in_progress') {
          cards.push({
            key: stage.id + '_' + sub.id,
            stageId: stage.id,
            subId: sub.id,
            stageName: stage.name,
            subName: sub.name,
            icon: sub.icon || stage.icon || '🔨',
            index: sj + 1,
            total: stageTotal
          });
        }
      }
    }
    this._inProgressTotal = cards.length;
    return cards;
  },

  loadCloudProgress: function() {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    // V1.14修复：有家庭组时用sync.pullProgress（含家庭合并），无家庭组时用progress.getProgress（本人数据）
    // 解决B加入家庭组后A切换tabbar回来看不到合并进度的问题（progress.getProgress无家庭合并逻辑）
    var hasFamily = !!app.globalData.family_id;
    if (hasFamily) {
      app.callCloudFunction('sync', { action: 'pullProgress' }).then(function(res) {
        if (self._isUnloaded) return;
        if (res && res.code === 0 && res.data) {
          // 构造cloudDoc格式，用applyCloudDataToLocal合并到本地（deepMergeObj保留双方数据）
          var cloudDoc = {
            globalData: res.data.globalData || {},
            typeData: res.data.typeData || {},
            globalBusinessData: {}
          };
          app.applyCloudDataToLocal(cloudDoc);
          self.initProgress(self.data.decorationType);
        }
      }).catch(function(err) {
        console.log('家庭组进度拉取失败，使用本地数据', err);
      });
      return;
    }
    // 无家庭组：原逻辑（只拉本人数据）
    app.callCloudFunction('progress', { action: 'getProgress', openid: openid }).then(function(res) {
      if (self._isUnloaded) return;
      if (res && res.code === 200 && res.data) {
        var progress = res.data;
        // 保护：本地已有新模型数据时，不使用云端数据覆盖
        var localStatus = wx.getStorageSync(self._getPrefix() + 'subStageStatus');
        var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;

        if (progress.subStageStatus && Object.keys(progress.subStageStatus).length > 0) {
          // 云端有新模型数据
          if (!localHasNewModel) {
            // 本地没有新模型数据，使用云端数据（新设备场景）
            var prefix = self._getPrefix();
            wx.setStorageSync(prefix + 'subStageStatus', progress.subStageStatus);
            if (progress.subStageUpdatedAt) {
              wx.setStorageSync(prefix + 'subStageUpdatedAt', progress.subStageUpdatedAt);
            }
            self.initProgress(self.data.decorationType);
          }
          // 本地已有新模型数据，不覆盖
        } else if (progress.currentStageIndex !== undefined) {
          // 云端只有旧模型数据
          if (!localHasNewModel) {
            wx.setStorageSync('currentStageIndex', progress.currentStageIndex);
            wx.setStorageSync('currentSubIndex', progress.currentSubIndex || 0);
            self.initProgress(self.data.decorationType);
          }
          // 本地已有新模型数据，不覆盖
        }
      }
    }).catch(function(err) {
      console.log('云函数progress暂不可用，使用本地数据', err);
    });
  },

  // 点击子阶段 → 跳转详情
  goToDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  // 点击阶段头部 → 切换展开/收起
  toggleStageExpand: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var expandedStages = this.data.expandedStages || {};
    expandedStages[stageId] = !expandedStages[stageId];
    this.setData({ expandedStages: expandedStages });
  },

  // 点击统计行天数 → 修改开工日期
  onEditStartDate: function(e) {
    var newDate = e.detail.value;
    var oldDate = wx.getStorageSync('progress_start_date');
    if (newDate === oldDate) return;  // 未变化
    wx.setStorageSync('progress_start_date', newDate);
    getApp().pushAllToCloud();
    this.initProgress(this.data.decorationType);
    wx.showToast({ title: '开工日期已更新', icon: 'success' });
  },

  // 点击阶段标题 → 跳转该阶段第一个子阶段
  goToStageDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index' });
  },

  // V1.14：点击家庭共享徽标 → 跳转家庭组管理页
  onFamilyBadgeTap: function() {
    wx.navigateTo({ url: '/pages/family/index' });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  changeType: function() {
    wx.navigateTo({ url: '/pages/type-select/index' });
  },

  // 添加自定义子阶段
  goToAddSub: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    wx.navigateTo({ url: '/pages/progress/add-sub?stageId=' + stageId });
  },

  // ============ V1.10 业主行动清单 ============

  // 加载待办轻量入口（最紧迫3条 pending）+ 统计 + 今日完成数
  // 修订：mini 只显示业主行动（next_prepare + custom），明确白名单（what_to_do 历史数据静默保留但不展示）
  // 排序规则（完整排序）：置顶 > 已逾期 > 截止临近(≤2天) > 有deadline按日期升序 > 系统生成(next_prepare) > 自定义(custom) > 无deadline按创建时间倒序
  // 今日已完成：基于 completed_at >= 今天0点统计，header 显示"今日+X"可点击查看
  // 过滤规则：next_prepare 系统待办只在子阶段 completed 时才生成与显示（语义：下一步准备建议）
  //   - 子阶段 in_progress/pending 的 next_prepare 待办视为历史脏数据，不显示
  loadTodoMini: function() {
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      var type = wx.getStorageSync('decoration_type') || 'rough';
      var subStageStatus = wx.getStorageSync(type + '_subStageStatus') || {};
      var stages = stagesData.getStages(type);

      // ===== next_prepare mini：实时从 subStageDetails 计算，不依赖 todos 集合的增删状态 =====
      // 规则：对每个 in_progress 子阶段，收集"上一个 completed 子阶段的 next_prepare + 自己的 next_prepare"
      // 多个 in_progress 时按子阶段先后顺序排列，文本去重（紧挨着的进行中子阶段的上下准备会重复）
      // todos 集合的 next_prepare 状态用于回填勾选状态（done/pending）
      var nextPrepareMini = [];
      var seenTitles = {};  // 文本去重
      // 构建 sub_stage_id -> todos 的映射，用于回填勾选状态
      var todosBySubId = {};
      list.forEach(function(t) {
        if (t.category === 'next_prepare' && t.sub_stage_id) {
          if (!todosBySubId[t.sub_stage_id]) todosBySubId[t.sub_stage_id] = [];
          todosBySubId[t.sub_stage_id].push(t);
        }
      });

      // 遍历所有阶段，收集 in_progress 子阶段相关的准备
      stages.forEach(function(stage) {
        var subs = stage.sub_stages || [];
        for (var i = 0; i < subs.length; i++) {
          var sub = subs[i];
          var status = subStageStatus[sub.id] || 'pending';
          if (status !== 'in_progress') continue;
          // 收集"上一个 completed 子阶段"的 next_prepare
          for (var j = i - 1; j >= 0; j--) {
            if ((subStageStatus[subs[j].id] || 'pending') === 'completed') {
              var prevDetails = subStageDetails[subs[j].id];
              if (prevDetails && prevDetails.next_prepare) {
                prevDetails.next_prepare.forEach(function(item) {
                  // V1.11：兼容对象 {text,type} 与纯字符串
                  var prepType = '';
                  var titleText = '';
                  if (item && typeof item === 'object') {
                    titleText = String(item.text || '').trim();
                    prepType = item.type || '';
                  } else {
                    titleText = String(item).trim();
                  }
                  var key = titleText;
                  if (!seenTitles[key]) {
                    seenTitles[key] = true;
                    // 匹配真实 todo：回填勾选状态 + 真实 id + completed_at
                    var done = false;
                    var realId = '';
                    var completedAt = 0;
                    var subTodos = todosBySubId[subs[j].id] || [];
                    for (var k = 0; k < subTodos.length; k++) {
                      if (String(subTodos[k].title).trim() === key) {
                        realId = subTodos[k].id || subTodos[k]._id || '';
                        completedAt = subTodos[k].completed_at || 0;
                        if (subTodos[k].status === 'done') { done = true; }
                        break;
                      }
                    }
                    nextPrepareMini.push({
                      id: realId,
                      title: titleText,
                      category: 'next_prepare',
                      type: 'system',
                      prepare_type: prepType,
                      status: done ? 'done' : 'pending',
                      sub_stage_id: subs[j].id,
                      stage_id: stage.id,
                      sub_stage_name: subs[j].name,
                      stage_name: stage.name,
                      completed_at: completedAt,
                      source: 'prev_completed'
                    });
                  }
                });
              }
              break;  // 只取最近的 completed
            }
          }
          // 收集当前 in_progress 子阶段的 next_prepare
          var curDetails = subStageDetails[sub.id];
          if (curDetails && curDetails.next_prepare) {
            curDetails.next_prepare.forEach(function(item) {
              // V1.11：兼容对象 {text,type} 与纯字符串
              var prepType = '';
              var titleText = '';
              if (item && typeof item === 'object') {
                titleText = String(item.text || '').trim();
                prepType = item.type || '';
              } else {
                titleText = String(item).trim();
              }
              var key = titleText;
              if (!seenTitles[key]) {
                seenTitles[key] = true;
                var done = false;
                var realId = '';
                var completedAt = 0;
                var subTodos = todosBySubId[sub.id] || [];
                for (var k = 0; k < subTodos.length; k++) {
                  if (String(subTodos[k].title).trim() === key) {
                    realId = subTodos[k].id || subTodos[k]._id || '';
                    completedAt = subTodos[k].completed_at || 0;
                    if (subTodos[k].status === 'done') { done = true; }
                    break;
                  }
                }
                nextPrepareMini.push({
                  id: realId,
                  title: titleText,
                  category: 'next_prepare',
                  type: 'system',
                  prepare_type: prepType,
                  status: done ? 'done' : 'pending',
                  sub_stage_id: sub.id,
                  stage_id: stage.id,
                  sub_stage_name: sub.name,
                  stage_name: stage.name,
                  completed_at: completedAt,
                  source: 'current_inprogress'
                });
              }
            });
          }
        }
      });

      // ===== custom 待办从 todos 集合读取 =====
      var customTodos = list.filter(function(t) { return t.category === 'custom'; });

      // 重排：进行中子阶段自身的准备优先（按子阶段先后顺序），再上一个完成子阶段的准备，最后自定义
      var curList = nextPrepareMini.filter(function(t) { return t.source === 'current_inprogress'; });
      var prevList = nextPrepareMini.filter(function(t) { return t.source === 'prev_completed'; });
      var orderedNextPrepare = curList.concat(prevList);
      var sortedCustom = that._sortTodosByUrgency(customTodos);
      var ownerTodos = orderedNextPrepare.concat(sortedCustom);
      var ownerDone = 0;
      ownerTodos.forEach(function(t) { if (t.status === 'done') ownerDone++; });
      var pending = ownerTodos.filter(function(t) { return t.status !== 'done'; });
      // 按子阶段先后顺序取前3条（不再按紧急度重排，保持进行中优先）
      var mini = pending.slice(0, 3).map(function(t, idx) {
        return {
          index: idx,
          id: t.id || t._id || '',
          title: t.title,
          type: t.type || 'custom',
          category: t.category || 'custom',
          prepare_type: t.prepare_type || '',
          prepTypeIcon: that._prepTypeIcon(t.prepare_type),
          status: t.status,
          subStageId: t.sub_stage_id || '',
          stageId: t.stage_id || '',
          subStageName: t.sub_stage_name || '',
          stageName: t.stage_name || '',
          completedAt: t.completed_at || 0,
          deadlineText: that._formatDeadline(t.deadline),
          urgent: that._isUrgent(t.deadline)
        };
      });
      // 今日已完成统计：completed_at >= 今天0点（基于全量 list，与今日完成弹窗一致）
      var todayStart = that._getTodayStart();
      var todayDone = list.filter(function(t) {
        return (t.category === 'next_prepare' || t.category === 'custom')
          && t.status === 'done' && t.completed_at && t.completed_at >= todayStart;
      });
      // 如果今日完成弹窗已打开，同步刷新列表
      if (that.data.todayDoneVisible) {
        that.setData({
          todoMiniList: mini,
          todoDoneCount: ownerDone,
          todoTotalCount: ownerTodos.length,
          todayDoneCount: todayDone.length,
          todayDoneList: todayDone.map(function(t) { return that._enrichTodayDone(t); })
        });
      } else {
        that.setData({
          todoMiniList: mini,
          todoDoneCount: ownerDone,
          todoTotalCount: ownerTodos.length,
          todayDoneCount: todayDone.length
        });
      }
    });
  },

  // 获取今天0点时间戳
  _getTodayStart: function() {
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    return now.getTime();
  },

  // 今日完成项展示字段补充
  _enrichTodayDone: function(t) {
    return {
      id: t.id || t._id,
      title: t.title,
      category: t.category || 'custom',
      subStageName: t.sub_stage_name || '',
      completedText: this._formatCompletedTime(t.completed_at)
    };
  },

  // 完成时间文案：刚刚(5分钟内) / 今天 HH:mm
  _formatCompletedTime: function(ts) {
    if (!ts) return '';
    var now = Date.now();
    var diff = now - ts;
    if (diff < 5 * 60 * 1000) return '刚刚';
    var d = new Date(ts);
    var hh = d.getHours().toString().padStart(2, '0');
    var mm = d.getMinutes().toString().padStart(2, '0');
    return '今天 ' + hh + ':' + mm;
  },

  // 点击 header "今日+X" → 弹出底部 sheet 显示今日完成项
  onShowTodayDone: function() {
    if (this.data.todayDoneCount === 0) return;
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      var todayStart = that._getTodayStart();
      var todayDone = list.filter(function(t) {
        return (t.category === 'next_prepare' || t.category === 'custom')
          && t.status === 'done' && t.completed_at && t.completed_at >= todayStart;
      });
      // 按完成时间倒序（最近完成排最前）
      todayDone.sort(function(a, b) { return (b.completed_at || 0) - (a.completed_at || 0); });
      that.setData({
        todayDoneVisible: true,
        todayDoneList: todayDone.map(function(t) { return that._enrichTodayDone(t); })
      });
    });
  },

  // 关闭今日完成弹窗
  onCloseTodayDone: function() {
    this.setData({ todayDoneVisible: false });
  },

  // 点击今日完成项的"恢复为待办" → 回退到 pending，completed_at 清零
  // 乐观更新：本地立即从今日完成列表移除 + 计数-1 + 刷新mini（可能重新出现）
  onRevertTodayDone: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    var that = this;
    // 本地立即移除该项 + 计数-1
    var newList = this.data.todayDoneList.filter(function(t) { return t.id !== id; });
    var newCount = Math.max(0, this.data.todayDoneCount - 1);
    this.setData({
      todayDoneList: newList,
      todayDoneCount: newCount
    });
    // 若今日完成已清空，自动关闭弹窗
    if (newCount === 0) {
      this.setData({ todayDoneVisible: false });
    }
    wx.showToast({ title: '已恢复为待办', icon: 'none', duration: 800 });
    // 云端异步更新 status=pending（todoStore 会自动清零 completed_at）
    todoStore.updateTodo(id, { status: 'pending' }, function() {
      if (!that._isUnloaded) that.loadTodoMini();
    });
  },

  // 待办紧迫度排序：置顶 > 已逾期 > 截止临近 > 有deadline升序 > 系统生成 > 自定义 > 无deadline按创建时间倒序
  _sortTodosByUrgency: function(arr) {
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    function deadlineDiffDays(t) {
      if (!t.deadline) return null;
      var d = new Date(t.deadline);
      d.setHours(0, 0, 0, 0);
      return Math.round((d - now) / 86400000);
    }
    function rank(t) {
      var diff = deadlineDiffDays(t);
      if (t.priority === 1) return 0;                 // 置顶
      if (diff !== null && diff < 0) return 1;        // 已逾期
      if (diff !== null && diff <= 2) return 2;       // 截止临近(今天/明天/后天)
      if (diff !== null) return 3;                    // 有deadline(未来)
      if (t.category === 'next_prepare') return 4;    // 系统生成
      if (t.category === 'custom') return 5;          // 自定义
      return 6;
    }
    var sorted = arr.slice().sort(function(a, b) {
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      // 同档内部排序
      var da = deadlineDiffDays(a), db = deadlineDiffDays(b);
      // 有 deadline 的按日期升序（负数已逾期排最前）
      if (da !== null && db !== null) return da - db;
      if (da !== null) return -1;
      if (db !== null) return 1;
      // 无 deadline 的按 created_at 倒序（新的在前）
      return (b.created_at || 0) - (a.created_at || 0);
    });
    return sorted;
  },

  // 截止日期文案：今天/明天/后天/X天后/M-D，无则空
  _formatDeadline: function(deadline) {
    if (!deadline) return '';
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    var d = new Date(deadline);
    d.setHours(0, 0, 0, 0);
    var diffDays = Math.round((d - now) / 86400000);
    if (diffDays < 0) return '已逾期';
    if (diffDays === 0) return '今天';
    if (diffDays === 1) return '明天';
    if (diffDays === 2) return '后天';
    if (diffDays <= 7) return diffDays + '天后';
    return (d.getMonth() + 1) + '/' + d.getDate();
  },

  _isUrgent: function(deadline) {
    if (!deadline) return false;
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    var d = new Date(deadline);
    d.setHours(0, 0, 0, 0);
    var diffDays = Math.round((d - now) / 86400000);
    return diffDays <= 2;
  },

  // V1.11：next_prepare 动作类型 → 图标（material🛒/contact📞/handover✋/confirm✓/other 空）
  _prepTypeIcon: function(type) {
    if (type === 'material') return '🛒';
    if (type === 'contact') return '📞';
    if (type === 'handover') return '✋';
    if (type === 'confirm') return '✓';
    return '';
  },

  // 点击 mini 待办项 → 切换完成状态（乐观更新）
  // V1.10 修订：不再刷新进度环（进度环已移除），仅刷新 mini 列表
  // V1.10 修订：完成时先显示划线+toast反馈，延迟600ms再刷新让done项消失，避免"点击直接消失"的疑惑
  // 修复：虚拟 next_prepare 项可能无真实 id（backfill 尚未生成），按 index 匹配乐观更新；
  //       无 id 时直接 addTodo 以目标状态创建（addTodo 在 done 时补 completed_at，联动今日完成）
  toggleTodoDone: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    var idx = e.currentTarget.dataset.index;
    var title = e.currentTarget.dataset.title;
    var subStageId = e.currentTarget.dataset.subStageId;
    var stageId = e.currentTarget.dataset.stageId;
    var subStageName = e.currentTarget.dataset.subStageName;
    var stageName = e.currentTarget.dataset.stageName;
    var prepareType = e.currentTarget.dataset.prepareType || '';
    var newStatus = status === 'done' ? 'pending' : 'done';
    var that = this;
    // 乐观更新本地 mini 列表（按 index 匹配，id 可能为空）
    var now = Date.now();
    var mini = this.data.todoMiniList.map(function(t, i) {
      if (i == idx) {
        return Object.assign({}, t, {
          status: newStatus,
          completed_at: newStatus === 'done' ? now : 0
        });
      }
      return t;
    });
    var doneCount = this.data.todoDoneCount + (newStatus === 'done' ? 1 : -1);
    // 今日完成联动：完成且今日 → +1；恢复且原本今日完成 → -1
    var todayStart = this._getTodayStart();
    var todayCount = this.data.todayDoneCount;
    var oldItem = this.data.todoMiniList[idx] || {};
    if (newStatus === 'done') {
      todayCount = todayCount + 1;
    } else if (oldItem.completed_at && oldItem.completed_at >= todayStart) {
      todayCount = Math.max(0, todayCount - 1);
    }
    this.setData({
      todoMiniList: mini,
      todoDoneCount: Math.max(0, doneCount),
      todayDoneCount: todayCount
    });
    // 反馈：完成时提示"已完成"，让用户知道是勾选完成而非删除
    if (newStatus === 'done') {
      wx.showToast({ title: '已完成', icon: 'success', duration: 800 });
    }
    if (id) {
      // 有真实 id：直接更新状态
      todoStore.updateTodo(id, { status: newStatus }, function() {
        var delay = newStatus === 'done' ? 600 : 0;
        setTimeout(function() {
          if (!that._isUnloaded) that.loadTodoMini();
        }, delay);
      });
    } else {
      // 虚拟项无真实 id：直接以目标状态创建（addTodo 会在 done 时补 completed_at，联动今日完成）
      todoStore.addTodo({
        title: title,
        type: 'system',
        category: 'next_prepare',
        prepare_type: prepareType,
        stage_id: stageId || '',
        sub_stage_id: subStageId || '',
        stage_name: stageName || '',
        sub_stage_name: subStageName || '',
        status: newStatus
      }, function() {
        var delay = newStatus === 'done' ? 600 : 0;
        setTimeout(function() {
          if (!that._isUnloaded) that.loadTodoMini();
        }, delay);
      });
    }
  },

  // 跳转全量待办清单页
  goToTodoList: function() {
    wx.navigateTo({ url: '/pages/todo/index' });
  },

  // V1.15 计划中就地展开/收起
  togglePlanExpand: function() {
    this.setData({ planExpanded: !this.data.planExpanded });
  },

  // V1.15 待办清单折叠/展开
  toggleTodoCollapsed: function() {
    this.setData({ todoCollapsed: !this.data.todoCollapsed });
  },

  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修进度，一起装个家',
      path: '/pages/progress/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修进度，一起装个家',
      query: ''
    };
  }
});
