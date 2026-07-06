Page({
  data: {
    currentTab: 'candidate',
    tabs: [
      { key: 'candidate', name: '候选人' },
      { key: 'selected', name: '已选定' },
      { key: 'merchant', name: '合作商家' }
    ],
    workers: [],
    filteredWorkers: [],
    candidateCount: 0,
    selectedCount: 0,
    merchantCount: 0
  },

  onLoad: function() {
    this.loadWorkers();
  },

  onShow: function() {
    this.loadWorkers();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadWorkers: function() {
    var that = this;
    var app = getApp();

    // 统一走 user_data 同步：先显示本地数据，再 pullCloudData 刷新
    // 理由：workers 集合从未创建，worker 云函数 list 从未返回数据
    // user_data.typeData.workers 是唯一数据源，pullCloudData 会把云端数据同步到本地
    that.loadLocalWorkers();

    // 拉取云端最新数据，完成后刷新本地显示
    if (app.globalData.openid && app.globalData.openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.pullCloudData().then(function() {
        if (that._isUnloaded) return;
        that.loadLocalWorkers();
      }).catch(function(err) {
        console.log('工人页面拉取云端数据失败', err);
      });
    }
  },

  loadLocalWorkers: function() {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var saved = wx.getStorageSync(typePrefix + '_workers');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }
    // 按 createTime 降序（新添加的在前）
    list.sort(function(a, b) {
      var ta = a.createTime || 0;
      var tb = b.createTime || 0;
      return tb - ta;
    });
    this.setData({ workers: list });
    this.filterWorkers();
  },

  filterWorkers: function() {
    var tab = this.data.currentTab;
    var workers = this.data.workers;
    var candidateCount = workers.filter(function(item) { return item.status === 'candidate' && item.type !== 'merchant'; }).length;
    var selectedCount = workers.filter(function(item) { return item.status === 'selected' && item.type !== 'merchant'; }).length;
    var merchantCount = workers.filter(function(item) { return item.type === 'merchant'; }).length;

    var list;
    if (tab === 'merchant') {
      list = workers.filter(function(item) { return item.type === 'merchant'; });
    } else {
      list = workers.filter(function(item) { return item.status === tab && item.type !== 'merchant'; });
    }
    this.setData({ filteredWorkers: list, candidateCount: candidateCount, selectedCount: selectedCount, merchantCount: merchantCount });
  },

  switchTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ currentTab: tab });
    this.filterWorkers();
  },

  addWorker: function() {
    var type = this.data.currentTab === 'merchant' ? 'merchant' : 'worker';
    wx.navigateTo({ url: '/pages/worker/add?type=' + type });
  },

  goToDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/worker/detail?id=' + id });
  },

  makeCall: function(e) {
    var phone = e.currentTarget.dataset.phone;
    if (!phone) {
      wx.showToast({ title: '暂无联系电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({ phoneNumber: phone });
  },

  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修人员，一起装个家',
      path: '/pages/worker/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修人员，一起装个家',
      query: ''
    };
  }
});
