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

  onUnload: function () {
    this._isUnloaded = true;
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
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('inspiration', {
        action: 'list',
        openid: openid
      }).then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.code === 200 && res.data) {
          var list = res.data.map(function(item) {
            item.id = item._id;
            return item;
          });
          that.setData({ inspirations: list });
          that.groupByStage();
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
          getApp().pushAllToCloud();
        } else {
          that.loadLocalInspirations();
        }
      }).catch(function(err) {
        if (that._isUnloaded) return;
        console.log('云端加载灵感图失败，使用本地数据', err);
        that.loadLocalInspirations();
      });
    } else {
      that.loadLocalInspirations();
    }
  },

  loadLocalInspirations: function() {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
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
          var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
          var app = getApp();
          var openid = app.globalData.openid;
          var isCloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;

          // 1. 本地立即更新（乐观删除）
          var list = that.data.inspirations.filter(function(item) {
            return item.id !== id;
          });
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
          that.setData({ inspirations: list });
          that.groupByStage();
          wx.showToast({ title: '已删除', icon: 'success' });

          // 2. 云端删除（失败时回滚本地，避免下次拉取又出现）
          if (isCloudUser) {
            app.callCloudFunction('inspiration', {
              action: 'delete',
              id: id
            }).then(function(r) {
              if (r && r.code === 200) {
                getApp().pushAllToCloud();
              } else {
                // 云端返回失败 → 重新从云端拉取，恢复被误删的项
                that.loadInspirations();
                wx.showToast({ title: '云端删除失败，已恢复', icon: 'none' });
              }
            }).catch(function(err) {
              console.log('云端删除失败', err);
              that.loadInspirations();
              wx.showToast({ title: '云端删除失败，已恢复', icon: 'none' });
            });
          } else {
            getApp().pushAllToCloud();
          }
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
