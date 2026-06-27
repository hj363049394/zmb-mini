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

          // 找到待删除项，获取其云端 _id（如果有）
          var targetItem = null;
          for (var i = 0; i < that.data.inspirations.length; i++) {
            if (that.data.inspirations[i].id === id) {
              targetItem = that.data.inspirations[i];
              break;
            }
          }
          var cloudId = targetItem && targetItem._id ? targetItem._id : id;

          // 1. 本地立即更新（乐观删除）
          var list = that.data.inspirations.filter(function(item) {
            return item.id !== id;
          });
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
          that.setData({ inspirations: list });
          that.groupByStage();
          wx.showToast({ title: '已删除', icon: 'success' });

          // 2. 云端删除（失败时仅打日志，不回滚本地避免体验混乱；
          //    下次进入页面 loadInspirations 会重新从云端拉取，已删的本地项不会重复出现）
          if (isCloudUser) {
            app.callCloudFunction('inspiration', {
              action: 'delete',
              id: cloudId
            }).then(function(r) {
              if (r && r.code === 200) {
                getApp().pushAllToCloud();
              } else {
                console.log('云端删除失败', r);
              }
            }).catch(function(err) {
              console.log('云端删除失败', err);
            });
          } else {
            getApp().pushAllToCloud();
          }
        }
      }
    });
  },

  // 分享：由 button open-type="share" 触发，分享具体灵感图
  onShareAppMessage: function(e) {
    var id = e.target && e.target.dataset ? e.target.dataset.id : '';
    var target = null;
    for (var i = 0; i < this.data.inspirations.length; i++) {
      if (this.data.inspirations[i].id === id) {
        target = this.data.inspirations[i];
        break;
      }
    }
    if (!target) {
      // 兜底：分享灵感图列表页
      return {
        title: '我在用「装明白」收集装修灵感图，一起装个家',
        path: '/pages/inspiration/index'
      };
    }
    var title = target.note
      ? ('装修灵感：' + target.note)
      : ('装修灵感图 · ' + (target.stageName || ''));
    if (title.length > 30) title = title.substring(0, 29) + '…';
    return {
      title: title,
      path: '/pages/inspiration/index',
      imageUrl: target.images && target.images.length > 0 ? target.images[0] : ''
    };
  }
});
