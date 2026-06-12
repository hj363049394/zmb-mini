var stagesData = require('../../data/stages.js');

Page({
  data: {
    step: 1, // 1=选择类型, 2=选择阶段
    types: [],
    selectedType: '',
    selectedTypeName: '',
    selectedTypeIcon: '',
    stages: [],
    selectedStageIndex: -1,
    selectedSubIndex: -1,
    expandedStageIndex: -1
  },

  onLoad: function () {
    var currentType = wx.getStorageSync('decoration_type') || '';
    var types = stagesData.types;
    var selectedTypeName = '';
    var selectedTypeIcon = '';
    if (currentType) {
      var found = types.find(function (t) { return t.id === currentType; });
      selectedTypeName = found ? found.name : '';
      selectedTypeIcon = found ? found.icon : '';
    }
    this.setData({
      types: types,
      selectedType: currentType,
      selectedTypeName: selectedTypeName,
      selectedTypeIcon: selectedTypeIcon
    });
  },

  // 步骤1：选择类型
  selectType: function (e) {
    var type = e.currentTarget.dataset.type;
    var typeItem = stagesData.types.find(function (t) { return t.id === type; });
    if (!typeItem.mvp) {
      wx.showToast({
        title: '该类型将在后续版本支持',
        icon: 'none'
      });
      return;
    }
    this.setData({
      selectedType: type,
      selectedTypeName: typeItem.name,
      selectedTypeIcon: typeItem.icon
    });
  },

  // 进入步骤2
  goToStep2: function () {
    if (!this.data.selectedType) {
      wx.showToast({
        title: '请先选择装修类型',
        icon: 'none'
      });
      return;
    }
    var stages = stagesData.getStages(this.data.selectedType);
    // 为每个阶段生成子阶段摘要
    stages = stages.map(function (stage) {
      var names = stage.sub_stages.map(function (sub) { return sub.name; });
      return Object.assign({}, stage, {
        sub_stages_summary: names.join('/')
      });
    });
    this.setData({
      step: 2,
      stages: stages,
      selectedStageIndex: -1,
      selectedSubIndex: -1,
      expandedStageIndex: -1
    });
  },

  // 返回步骤1
  goToStep1: function () {
    this.setData({ step: 1 });
  },

  // 选择阶段
  selectStage: function (e) {
    var index = e.currentTarget.dataset.index;
    var stages = this.data.stages;
    var stage = stages[index];

    // 找到第一个非可选的子阶段作为默认选中
    var defaultSubIndex = 0;
    for (var i = 0; i < stage.sub_stages.length; i++) {
      if (!stage.sub_stages[i].optional) {
        defaultSubIndex = i;
        break;
      }
    }

    this.setData({
      selectedStageIndex: index,
      expandedStageIndex: index,
      selectedSubIndex: defaultSubIndex
    });
  },

  // 选择子阶段
  selectSubStage: function (e) {
    var subIndex = e.currentTarget.dataset.subIndex;
    this.setData({ selectedSubIndex: subIndex });
  },

  // 确认选择，进入进度首页
  confirmAndStart: function () {
    if (this.data.selectedStageIndex < 0) {
      wx.showToast({
        title: '请选择当前阶段',
        icon: 'none'
      });
      return;
    }

    var type = this.data.selectedType;
    var stageIndex = this.data.selectedStageIndex;
    var subIndex = this.data.selectedSubIndex;

    // 保存到本地存储
    wx.setStorageSync('decoration_type', type);
    wx.setStorageSync('currentStageIndex', stageIndex);
    wx.setStorageSync('currentSubIndex', subIndex);
    wx.setStorageSync('progress_start_date', new Date().toISOString().split('T')[0]);

    // 同步到云端
    var app = getApp();
    app.syncProgressToCloud();

    // 跳转进度首页
    wx.reLaunch({
      url: '/pages/progress/index'
    });
  }
});
