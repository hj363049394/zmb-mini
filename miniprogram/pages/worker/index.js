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
    var openid = app.globalData.openid;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      // 收集本地记录的 _id，用于精准认领自己的孤儿记录
      var localSaved = wx.getStorageSync(typePrefix + '_workers');
      var localList = [];
      if (localSaved) {
        try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
      }
      var localIds = [];
      for (var k = 0; k < localList.length; k++) {
        if (localList[k]._id) localIds.push(localList[k]._id);
      }

      app.callCloudFunction('worker', {
        action: 'list',
        openid: openid,
        localIds: localIds
      }).then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.code === 200 && res.data) {
          var list = res.data.map(function(item) {
            item.id = item._id;
            return item;
          });
          // 多端合并：保留本地独有项（未同步到云端的工人）
          // 修复场景：B端本地新增了工人但还没pushAll，云端list返回只有A端的工人
          // 直接覆盖会导致B端本地新增的工人从UI消失
          var localOnlyItems = localList.filter(function(localItem) {
            if (!localItem._id) return true; // 本地新增未同步
            for (var i = 0; i < list.length; i++) {
              if (list[i]._id === localItem._id) return false;
            }
            return true; // 本地有_id但云端没有，保留
          });
          var mergedList = list.concat(localOnlyItems);
          // 按 createTime 降序（新添加的在前）
          mergedList.sort(function(a, b) {
            var ta = a.createTime || 0;
            var tb = b.createTime || 0;
            return tb - ta;
          });
          that.setData({ workers: mergedList });
          that.filterWorkers();
          wx.setStorageSync(typePrefix + '_workers', JSON.stringify(mergedList));
          // P2-B 修复：云端拉取后回推 user_data，确保跨设备同步链路完整
          // 否则本地新增但未上传 user_data 的工人不会出现在其他设备
          app.pushAllToCloud();
        } else {
          that.loadLocalWorkers();
        }
      }).catch(function(err) {
        if (that._isUnloaded) return;
        console.log('云端加载工人失败，使用本地数据', err);
        that.loadLocalWorkers();
      });
    } else {
      that.loadLocalWorkers();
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
