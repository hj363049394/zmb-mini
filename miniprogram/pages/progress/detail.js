var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');

// 施工阶段子阶段详情数据
var subStageDetails = {
  'sub_sd': {
    what_to_do: ['确认电路走向和开关位置', '水路改造打压测试', '强弱电分管铺设', '水电点位确认'],
    how_to_check: ['冷热水管间距≥15cm', '打压0.8MPa持压30分钟', '强弱电间距≥30cm'],
    next_prepare: ['预约防水施工', '确认瓷砖款式和数量', '准备地漏和门槛石'],
    trade: '水电'
  },
  'sub_fs': {
    what_to_do: ['卫生间地面清理', '涂刷防水涂料2-3遍', '门口做挡水条', '闭水试验48小时'],
    how_to_check: ['闭水试验48h无渗漏', '淋浴区防水≥1.8m', '卫生间墙面上翻≥30cm'],
    next_prepare: ['确认瓷砖到货', '预约瓦工进场', '准备地漏和角阀'],
    trade: '防水'
  },
  'sub_wg': {
    what_to_do: ['铺贴墙砖', '铺贴地砖', '安装地漏', '做地面找平'],
    how_to_check: ['墙砖空鼓率≤5%', '地砖空鼓率≤3%', '地漏排水顺畅'],
    next_prepare: ['预约木工测量', '确认吊顶方案', '准备板材'],
    trade: '瓦工'
  },
  'sub_mg': {
    what_to_do: ['吊顶龙骨安装', '石膏板封面', '柜体制作安装', '窗帘盒制作'],
    how_to_check: ['石膏板V型缝处理', '吊顶转角7字板', '吊顶牢固无松动'],
    next_prepare: ['预约油漆工', '确认乳胶漆色号', '准备网格布和角条'],
    trade: '木工'
  },
  'sub_yq': {
    what_to_do: ['墙面挂网格布', '刮腻子2-3遍', '打磨平整', '底漆1遍+面漆2遍'],
    how_to_check: ['墙面网格布满铺', '阴阳角条顺直', '墙面无开裂无起皮'],
    next_prepare: ['预约橱柜复测', '确认木门尺寸', '准备五金件'],
    trade: '油漆'
  }
};

Page({
  data: {
    stageId: '',
    subId: '',
    subStage: null,
    stageName: '',
    details: null,
    status: 'locked',
    dayCount: 0,
    collapsed: { what: false, check: false, next: true },
    // 前期准备阶段专用
    isPrep: false,
    prepSubStages: [],
    prepNextPreparations: [],
    prepCollapsed: {}
  },

  onLoad: function(options) {
    var stageId = options.stageId || '';
    var subId = options.subId || '';
    var isPrep = options.isPrep === '1';
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    var subStage = null;
    var stageName = '';
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        if (sub.id === subId) {
          subStage = sub;
          stageName = stage.name;
        }
      });
    });

    // 前期准备阶段
    if (isPrep || stageId === 'stage_1') {
      var prepSubStages = prepData.getSubStagesWithStatus();
      var prepCollapsed = {};
      prepSubStages.forEach(function(sub) {
        prepCollapsed[sub.id] = false; // 默认展开
      });
      this.setData({
        stageId: stageId,
        subId: subId,
        subStage: subStage || { id: 'sub_yf', name: '前期准备', icon: '📋' },
        stageName: '前期准备',
        isPrep: true,
        prepSubStages: prepSubStages,
        prepNextPreparations: prepData.nextPreparations,
        prepCollapsed: prepCollapsed,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 施工阶段
    var details = subStageDetails[subId] || { what_to_do: [], how_to_check: [], next_prepare: [], trade: '' };

    var currentSubId = wx.getStorageSync('currentSubId') || '';
    var completedSubs = wx.getStorageSync('completedSubs') || [];
    var status = 'locked';
    if (completedSubs.indexOf(subId) !== -1) {
      status = 'done';
    } else if (subId === currentSubId) {
      status = 'current';
    }

    var dayCount = 0;
    if (status === 'current') {
      dayCount = this._calcDayCount();
    }

    this.setData({
      stageId: stageId,
      subId: subId,
      subStage: subStage,
      stageName: stageName,
      details: details,
      status: status,
      dayCount: dayCount
    });
  },

  _calcDayCount: function() {
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      return Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
    }
    return 1;
  },

  toggleCollapse: function(e) {
    var key = e.currentTarget.dataset.key;
    var collapsed = this.data.collapsed;
    collapsed[key] = !collapsed[key];
    this.setData({ collapsed: collapsed });
  },

  // 前期准备阶段：折叠面板
  togglePrepCollapse: function(e) {
    var subId = e.currentTarget.dataset.subId;
    var prepCollapsed = this.data.prepCollapsed;
    prepCollapsed[subId] = !prepCollapsed[subId];
    this.setData({ prepCollapsed: prepCollapsed });
  },

  // 前期准备阶段：切换准备事项完成状态
  togglePrepItem: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    prepData.toggleItem(itemId);
    var prepSubStages = prepData.getSubStagesWithStatus();
    this.setData({ prepSubStages: prepSubStages });
  },

  // 前期准备阶段：标记完成
  completePrep: function() {
    var that = this;
    wx.showModal({
      title: '确认完成',
      content: '确认前期准备已完成？完成后将进入基础工程阶段',
      confirmColor: '#00B894',
      success: function(res) {
        if (res.confirm) {
          wx.setStorageSync('currentStageIndex', 1);
          wx.setStorageSync('currentSubIndex', 0);
          // 同步到云端
          var app = getApp();
          app.syncProgressToCloud();
          wx.reLaunch({
            url: '/pages/progress/index'
          });
        }
      }
    });
  },

  goToReference: function() {
    var trade = this.data.details.trade || '';
    var tradesA = ['水电', '防水', '瓦工'];
    var pkg = tradesA.indexOf(trade) >= 0 ? 'packageRefA' : 'packageRefB';
    wx.navigateTo({ url: '/' + pkg + '/pages/reference/index?trade=' + trade });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index?subId=' + this.data.subId });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  goToChecklist: function() {
    wx.switchTab({ url: '/pages/checklist/checklist' });
  },

  goToReport: function() {
    var trade = this.data.details.trade || '';
    if (!trade) {
      wx.showToast({ title: '暂无验收报告', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/checklist/report?trade=' + encodeURIComponent(trade)
    });
  }
});
