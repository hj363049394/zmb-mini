var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');
var tradeStageMap = require('../../data/tradeStageMap');

Page({
  data: {
    decorationType: '',
    typeName: '',
    currentStageIndex: 0,
    currentSubIndex: 0,
    currentStage: null,
    currentSub: null,
    prevSub: null,
    nextSub: null,
    nextStageInfo: null,
    progressPercent: 0,
    currentDay: 1,
    showFullTimeline: false,
    stages: [],
    // 前期准备阶段专用
    isPrepStage: false,
    prepSubStages: [],
    prepCompletedCount: 0,
    prepTotalCount: 3,
    prepPercent: 0,
    stageEstimatedDays: 0,
    stageElapsedDays: 0,
    stageWarning: false
  },

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type');
    if (!type) {
      wx.redirectTo({ url: '/pages/type-select/index' });
      return;
    }
    this.initProgress(type);
  },

  onShow: function() {
    var type = wx.getStorageSync('decoration_type');
    if (type) {
      this.initProgress(type);
    }
    var that = this;
    setTimeout(function() {
      that.loadCloudProgress();
    }, 1000);
  },

  initProgress: function(type) {
    var stages = stagesData.getStages(type);
    var typeItem = stagesData.types.find(function(t) { return t.id === type; });

    var savedStageIdx = wx.getStorageSync('currentStageIndex') || 0;
    var savedSubIdx = wx.getStorageSync('currentSubIndex') || 0;

    var currentStageIndex = savedStageIdx;
    var currentSubIndex = savedSubIdx;

    if (currentStageIndex >= stages.length) {
      currentStageIndex = stages.length - 1;
    }
    var currentStage = stages[currentStageIndex];
    if (currentSubIndex >= currentStage.sub_stages.length) {
      currentSubIndex = currentStage.sub_stages.length - 1;
    }

    var currentSub = currentStage.sub_stages[currentSubIndex];

    // 判断是否为前期准备阶段
    var isPrepStage = currentStageIndex === 0;

    var prevSub = null;
    if (currentSubIndex > 0) {
      prevSub = currentStage.sub_stages[currentSubIndex - 1];
    } else if (currentStageIndex > 0) {
      var prevStage = stages[currentStageIndex - 1];
      prevSub = prevStage.sub_stages[prevStage.sub_stages.length - 1];
    }

    var nextSub = null;
    var nextStageInfo = currentStage;
    if (currentSubIndex < currentStage.sub_stages.length - 1) {
      nextSub = currentStage.sub_stages[currentSubIndex + 1];
      nextStageInfo = currentStage;
    } else if (currentStageIndex < stages.length - 1) {
      nextStageInfo = stages[currentStageIndex + 1];
      nextSub = nextStageInfo.sub_stages[0];
    }

    var totalSubs = 0;
    var completedSubs = 0;
    stages.forEach(function(s) {
      totalSubs += s.sub_stages.length;
    });
    for (var i = 0; i < currentStageIndex; i++) {
      completedSubs += stages[i].sub_stages.length;
    }
    completedSubs += currentSubIndex;
    var percent = Math.round(completedSubs / totalSubs * 100);

    var timelineStages = stages.map(function(stage, si) {
      var stageStatus = 'locked';
      if (si < currentStageIndex) stageStatus = 'done';
      else if (si === currentStageIndex) stageStatus = 'current';

      var subStages = stage.sub_stages.map(function(sub, subi) {
        var subStatus = 'locked';
        var isCurrent = false;
        if (si < currentStageIndex) {
          subStatus = 'done';
        } else if (si === currentStageIndex) {
          if (subi < currentSubIndex) subStatus = 'done';
          else if (subi === currentSubIndex) {
            subStatus = 'current';
            isCurrent = true;
          }
        }
        return Object.assign({}, sub, { _status: subStatus, _isCurrent: isCurrent });
      });

      return Object.assign({}, stage, { _status: stageStatus, sub_stages: subStages });
    });

    var startDate = wx.getStorageSync('progress_start_date');
    var currentDay = 1;
    if (startDate) {
      var start = new Date(startDate);
      var now = new Date();
      currentDay = Math.max(1, Math.ceil((now - start) / (1000 * 60 * 60 * 24)));
    }

    // 计算工期信息
    var stageEstimatedDays = 0;
    var stageElapsedDays = 0;
    var stageWarning = false;

    if (startDate && currentStageIndex > 0) {
      var rawStages = stagesData.getStages(type);
      if (currentStageIndex < rawStages.length) {
        stageEstimatedDays = rawStages[currentStageIndex].estimatedDays || 0;
      }
      // 计算当前阶段已用天数：总天数减去前面阶段的工期之和
      var prevDays = 0;
      for (var pi = 0; pi < currentStageIndex; pi++) {
        prevDays += (rawStages[pi].estimatedDays || 0);
      }
      stageElapsedDays = Math.max(0, currentDay - prevDays);
      stageWarning = stageEstimatedDays > 0 && stageElapsedDays > stageEstimatedDays;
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

    this.setData({
      decorationType: type,
      typeName: typeItem ? typeItem.name : '',
      stages: timelineStages,
      currentStageIndex: currentStageIndex,
      currentSubIndex: currentSubIndex,
      currentStage: currentStage,
      currentSub: currentSub,
      prevSub: prevSub,
      nextSub: nextSub,
      nextStageInfo: nextStageInfo,
      progressPercent: percent,
      currentDay: currentDay,
      isPrepStage: isPrepStage,
      prepSubStages: prepSubStages,
      prepCompletedCount: prepCompletedCount,
      prepTotalCount: prepTotalCount,
      prepPercent: prepPercent,
      stageEstimatedDays: stageEstimatedDays,
      stageElapsedDays: stageElapsedDays,
      stageWarning: stageWarning
    });
  },

  loadCloudProgress: function() {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction('progress', { action: 'getProgress', openid: openid }).then(function(res) {
      if (res && res.code === 200 && res.data) {
        var progress = res.data;
        if (progress.currentStageIndex !== undefined) {
          wx.setStorageSync('currentStageIndex', progress.currentStageIndex);
          wx.setStorageSync('currentSubIndex', progress.currentSubIndex || 0);
          self.initProgress(self.data.decorationType);
        }
      }
    }).catch(function(err) {
      console.log('云函数progress暂不可用，使用本地数据', err);
    });
  },

  toggleTimeline: function() {
    this.setData({ showFullTimeline: !this.data.showFullTimeline });
  },

  goToDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId || '';
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  // 前期准备阶段：查看准备清单
  goToPrepDetail: function() {
    wx.navigateTo({ url: '/pages/progress/detail?stageId=stage_1&subId=sub_yf&isPrep=1' });
  },

  // 跳转到验收清单，通过 globalData 中转当前工种
  goToChecklist: function() {
    var currentSubId = this.data.currentSub ? this.data.currentSub.id : null;
    var targetTrade = null;
    if (currentSubId) {
      targetTrade = tradeStageMap.getTradeBySubId(currentSubId);
    }
    // 通过 globalData 中转（switchTab 不支持 query 参数）
    var app = getApp();
    app.globalData.targetChecklistTrade = targetTrade;
    wx.switchTab({ url: '/pages/checklist/checklist' });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index' });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  changeType: function() {
    wx.navigateTo({ url: '/pages/type-select/index' });
  }
});
