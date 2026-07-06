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
    // 不调用 pushAllToCloud：避免把空数据推到云端覆盖原有数据
    // 云端数据由 app.js 的 pullCloudData 在登录后自动拉取
    wx.setStorageSync('decoration_type', type);

    // 跳转进度首页（新用户进入前期准备阶段，可看到"我已开工，快速设置进度"入口）
    wx.reLaunch({
      url: '/pages/progress/index'
    });
  }
});
