var stagesData = require('../../data/stages.js');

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
    // 新用户未选择装修类型时显示引导卡片（避免启动页早期路由跳转破坏真机调试通道）
    needSelectType: false
  },

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type');
    if (!type) {
      // 不在启动页 onLoad 中发起路由跳转，改为显示空状态卡片引导用户主动点击
      // 否则会触发 "adapter page not exists" / "getCurrentRoutePath undefined" 等框架内部错误
      this.setData({ needSelectType: true });
      return;
    }
    this.initProgress(type);
  },

  // 新用户引导卡片：点击进入装修类型选择
  goToTypeSelect: function() {
    wx.navigateTo({ url: '/pages/type-select/index' });
  },

  onShow: function() {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    var type = wx.getStorageSync('decoration_type');
    if (type) {
      // 用户从 type-select 选完类型返回时，需隐藏引导卡片
      if (this.data.needSelectType) {
        this.setData({ needSelectType: false });
      }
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
