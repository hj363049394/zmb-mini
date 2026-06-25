var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');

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
    // 前期准备阶段
    isPrepStage: false,
    prepSubStages: [],
    prepCompletedCount: 0,
    prepTotalCount: 3,
    prepPercent: 0,
    // 工期
    stageEstimatedDays: 0,
    stageElapsedDays: 0,
    stageWarning: false,
    // 阶段展开状态：{ stageId: true/false }
    expandedStages: {}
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
    var type = wx.getStorageSync('decoration_type');
    if (type) {
      this.initProgress(type);
    }
    var that = this;
    // 清理上一次未执行的延时，避免页面切换后回调到已销毁的 webview
    if (this._cloudLoadTimer) {
      clearTimeout(this._cloudLoadTimer);
    }
    this._cloudLoadTimer = setTimeout(function() {
      that._cloudLoadTimer = null;
      if (!that._isUnloaded) {
        that.loadCloudProgress();
      }
    }, 1000);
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
      // 没有任何进度数据，初始化为前期准备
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

    // 判断是否为前期准备阶段
    // 一旦标记过前期准备完成（progress_start_date 已设置）或任何子阶段已开始，则不再回到前期准备视图
    var prepMarkedDone = !!wx.getStorageSync('progress_start_date');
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
    var isPrepStage = !prepMarkedDone && !hasStarted;
    if (allSubIds.length === 0) isPrepStage = true;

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
        status: stageStatus,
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

    // 前期准备阶段数据
    var prepSubStages = [];
    var prepCompletedCount = 0;
    var prepTotalCount = 3;
    var prepPercent = 0;
    if (isPrepStage) {
      prepSubStages = prepData.getSubStagesWithStatus();
      prepCompletedCount = prepSubStages.filter(function(s) { return s.status === 'completed'; }).length;
      prepPercent = Math.round(prepCompletedCount / prepTotalCount * 100);
    }

    // 智能默认展开：进行中阶段展开，其他收起；仅首次初始化时设置
    var expandedStages = this.data.expandedStages || {};
    if (Object.keys(expandedStages).length === 0) {
      timelineStages.forEach(function(stage) {
        expandedStages[stage.id] = (stage.status === 'current');
      });
    }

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
      isPrepStage: isPrepStage,
      prepSubStages: prepSubStages,
      prepCompletedCount: prepCompletedCount,
      prepTotalCount: prepTotalCount,
      prepPercent: prepPercent,
      expandedStages: expandedStages
    });
  },

  loadCloudProgress: function() {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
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

  // 点击阶段标题 → 跳转该阶段第一个子阶段
  goToStageDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  // 前期准备阶段：查看准备清单
  goToPrepDetail: function() {
    wx.navigateTo({ url: '/pages/progress/detail?stageId=stage_1&subId=sub_yf&isPrep=1' });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index' });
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
  }
});