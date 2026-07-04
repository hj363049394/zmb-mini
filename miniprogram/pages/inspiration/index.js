var stagesData = require('../../data/stages.js');

Page({
  data: {
    currentStage: 'all',
    stageOptions: [],
    inspirations: [],
    groupedInspirations: [],
    // 自定义操作抽屉状态
    actionSheetVisible: false,
    deleteConfirmVisible: false,
    activeActionId: '',
    activeInspiration: null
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
    // 根据装修类型动态获取阶段配置（按子阶段粒度筛选，含 id 用于双写匹配）
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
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

    // 阶段筛选：按 sub_stage_id 匹配，缺失 fallback 到旧 stage 字段（sub_stage_id 在迁移中未变更，直接比较即可）
    if (currentStage !== 'all') {
      items = items.filter(function(item) {
        var rSubId = item.sub_stage_id || item.stage || '';
        return rSubId === currentStage;
      });
    }

    // 按子阶段名分组：优先通过 sub_stage_id 反查当前名（保证改名后显示一致），fallback 到旧 stageName
    var groups = {};
    var groupOrder = [];
    for (var i = 0; i < items.length; i++) {
      var subId = items[i].sub_stage_id || items[i].stage || '';
      var groupName = '';
      if (subId) {
        groupName = stagesData.resolveNameById(subId) || '';
      }
      if (!groupName) {
        groupName = items[i].stageName || '未分类';
      }
      if (!groups[groupName]) {
        groups[groupName] = [];
        groupOrder.push(groupName);
      }
      groups[groupName].push(items[i]);
    }

    // 按首次出现顺序输出分组
    var grouped = [];
    for (var k = 0; k < groupOrder.length; k++) {
      grouped.push({ name: groupOrder[k], items: groups[groupOrder[k]] });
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

  // 点击灵感图卡片：跳转详情页
  onTapInspiration: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    // 长按唤起抽屉时会先触发 longpress，bindtap 会被小程序自动忽略，无需特殊处理
    wx.navigateTo({ url: '/pages/inspiration/detail?id=' + id });
  },

  // 长按灵感图：唤起自定义操作抽屉（替代 wx.showActionSheet）
  onLongPressInspiration: function(e) {
    var id = e.currentTarget.dataset.id;
    var record = null;
    for (var i = 0; i < this.data.inspirations.length; i++) {
      if (this.data.inspirations[i].id === id) {
        record = this.data.inspirations[i];
        break;
      }
    }
    if (!record) return;
    this.setData({
      actionSheetVisible: true,
      deleteConfirmVisible: false,
      activeActionId: id,
      activeInspiration: record
    });
  },

  // 阻止抽屉内滚动穿透
  noop: function() {},

  // 关闭操作抽屉
  closeActionSheet: function() {
    this.setData({
      actionSheetVisible: false,
      deleteConfirmVisible: false,
      activeActionId: ''
    });
  },

  // 点击编辑
  onTapEdit: function() {
    var id = this.data.activeActionId;
    this.setData({
      actionSheetVisible: false,
      activeActionId: ''
    });
    wx.navigateTo({ url: '/pages/inspiration/add?id=' + id });
  },

  // 点击删除：切到二次确认抽屉
  onTapDelete: function() {
    this.setData({ deleteConfirmVisible: true });
  },

  // 二次确认返回主操作抽屉
  backToActionSheet: function() {
    this.setData({ deleteConfirmVisible: false });
  },

  // 确认删除
  confirmDelete: function() {
    var id = this.data.activeActionId;
    this.setData({
      actionSheetVisible: false,
      deleteConfirmVisible: false,
      activeActionId: ''
    });
    this.deleteInspiration(id);
  },

  deleteInspiration: function(id) {
    var that = this;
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
  },

  // 分享功能已暂时关闭
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      path: '/pages/inspiration/index'
    };
  }
});
