var stagesData = require('../../data/stages.js');

Page({
  data: {
    types: [],
    selectedType: '',
    selectedTypeName: '',
    selectedTypeIcon: ''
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

  // 选择类型
  selectType: function (e) {
    var type = e.currentTarget.dataset.type;
    var typeItem = stagesData.types.find(function (t) { return t.id === type; });
    this.setData({
      selectedType: type,
      selectedTypeName: typeItem.name,
      selectedTypeIcon: typeItem.icon
    });
  },

  // 确认选择，进入进度首页
  // V1.9：移除原步骤2（选阶段），选完类型直接进入进度页前期准备阶段
  // 新用户不设置 progress_start_date，由前期准备页的"开始施工"或"我已开工，快速设置进度"触发
  confirmAndStart: function () {
    if (!this.data.selectedType) {
      wx.showToast({
        title: '请先选择装修类型',
        icon: 'none'
      });
      return;
    }

    var type = this.data.selectedType;

    // 只保存装修类型，不设置 currentStageIndex/currentSubIndex/progress_start_date
    wx.setStorageSync('decoration_type', type);

    // 推送新 decoration_type 到云端，确保类型切换跨设备同步
    // 安全性：sync.pushAll 已使用 deepMerge 合并策略，本地空字段不会覆盖云端已有数据
    // （避免类型切换被云端旧数据回滚）
    var app = getApp();
    if (app && app.pushAllToCloud) {
      app.pushAllToCloud();
    }

    // 跳转进度首页（新用户进入前期准备阶段，可看到"我已开工，快速设置进度"入口）
    wx.reLaunch({
      url: '/pages/progress/index'
    });
  }
});
