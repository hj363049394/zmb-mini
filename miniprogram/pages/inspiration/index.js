var stagesData = require('../../data/stages.js');

Page({
  data: {
    currentStage: 'all',
    stageOptions: [],
    inspirations: [],
    groupedInspirations: []
  },

  onLoad: function() {
    this.initStageOptions();
    this.loadInspirations();
  },

  onShow: function() {
    this.loadInspirations();
  },

  initStageOptions: function() {
    var stages = stagesData.stages;
    var options = [{ id: 'all', name: '全部阶段' }];
    for (var i = 0; i < stages.length; i++) {
      var subs = stages[i].sub_stages;
      for (var j = 0; j < subs.length; j++) {
        options.push({ id: subs[j].id, name: subs[j].name });
      }
    }
    this.setData({ stageOptions: options });
  },

  loadInspirations: function() {
    var saved = wx.getStorageSync('inspirations');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }
    this.setData({ inspirations: list });
    this.groupByStage();
  },

  groupByStage: function() {
    var items = this.data.inspirations;
    var currentStage = this.data.currentStage;

    if (currentStage !== 'all') {
      items = items.filter(function(item) {
        return item.stage === currentStage;
      });
    }

    var groups = {};
    for (var i = 0; i < items.length; i++) {
      var stageName = items[i].stageName || '未分类';
      if (!groups[stageName]) {
        groups[stageName] = [];
      }
      groups[stageName].push(items[i]);
    }

    var grouped = [];
    for (var key in groups) {
      grouped.push({ name: key, items: groups[key] });
    }

    this.setData({ groupedInspirations: grouped });
  },

  switchStage: function(e) {
    var stage = e.currentTarget.dataset.stage;
    this.setData({ currentStage: stage });
    this.groupByStage();
  },

  addInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/add' });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    var urls = e.currentTarget.dataset.urls;
    wx.previewImage({ current: url, urls: urls });
  },

  deleteInspiration: function(e) {
    var that = this;
    var id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这张灵感图吗？',
      confirmColor: '#D63031',
      success: function(res) {
        if (res.confirm) {
          var list = that.data.inspirations.filter(function(item) {
            return item.id !== id;
          });
          wx.setStorageSync('inspirations', JSON.stringify(list));
          that.setData({ inspirations: list });
          that.groupByStage();
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  shareToWorker: function(e) {
    var item = e.currentTarget.dataset.item;
    wx.showActionSheet({
      itemList: ['转发给微信好友', '复制链接'],
      success: function(res) {
        if (res.tapIndex === 0) {
          wx.showToast({ title: '请使用右上角转发', icon: 'none' });
        } else if (res.tapIndex === 1) {
          wx.setClipboardData({
            data: item.note || '灵感图分享',
            success: function() {
              wx.showToast({ title: '已复制', icon: 'success' });
            }
          });
        }
      }
    });
  }
});
