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

    // 先立即显示本地数据，避免云端加载期间空白
    that.loadLocalWorkers();

    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      // 收集本地记录的 _id，用于精准认领自己的孤儿记录 + 清理误认领的他人记录
      var localSaved = wx.getStorageSync(typePrefix + '_workers');
      var localList = [];
      if (localSaved) {
        try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
      }
      var localIds = [];
      for (var k = 0; k < localList.length; k++) {
        if (localList[k]._id) localIds.push(localList[k]._id);
      }

      // 先清理：将云端误认领的他人记录（有自己 _openid 但不在 localIds 中）的 _openid 清空
      // 修复之前批量认领所有孤儿记录导致的"显示所有人数据"问题
      var cleanupPromise = Promise.resolve();
      if (localIds.length > 0) {
        cleanupPromise = app.callCloudFunction('worker', {
          action: 'unclaimNonLocal',
          openid: openid,
          localIds: localIds
        }).catch(function() { return null; });
      }

      cleanupPromise.then(function() {
        return app.callCloudFunction('worker', {
          action: 'list',
          openid: openid,
          localIds: localIds,
          type: typePrefix
        });
      }).then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.code === 200 && res.data) {
          var cloudList = res.data.map(function(item) {
            item.id = item._id;
            return item;
          });

          // 合并：保留本地未同步到云端的项（无 _id 的为本地新增/编辑，云端还没拉到）
          // 避免保存后立即返回列表页时，云端 list 返回旧数据覆盖刚写入的本地新数据
          var localSavedMerge = wx.getStorageSync(typePrefix + '_workers');
          var localListMerge = [];
          if (localSavedMerge) {
            try { localListMerge = JSON.parse(localSavedMerge); } catch (e) { localListMerge = []; }
          }
          var localOnlyItems = localListMerge.filter(function(localItem) {
            // 本地有 _id 但云端已删的项也会被过滤掉（以云端为准）
            if (!localItem._id) return true; // 本地新增未同步
            // 检查云端是否还存在这条
            for (var i = 0; i < cloudList.length; i++) {
              if (cloudList[i]._id === localItem._id) return false;
            }
            // 本地有 _id 但云端没有 —— 可能是云端删除未同步回本地，保守起见保留
            return true;
          });

          // 合并：云端全量 + 本地独有项（去重 by _id）
          var mergedList = cloudList.slice();
          var cloudIds = {};
          for (var i = 0; i < cloudList.length; i++) {
            if (cloudList[i]._id) cloudIds[cloudList[i]._id] = true;
          }
          for (var j = 0; j < localOnlyItems.length; j++) {
            if (localOnlyItems[j]._id && cloudIds[localOnlyItems[j]._id]) continue;
            mergedList.push(localOnlyItems[j]);
          }

          // 按 createTime 降序
          mergedList.sort(function(a, b) {
            var ta = a.createTime || 0;
            var tb = b.createTime || 0;
            return tb - ta;
          });

          that.setData({ workers: mergedList });
          that.filterWorkers();
          wx.setStorageSync(typePrefix + '_workers', JSON.stringify(mergedList));
        }
      }).catch(function(err) {
        if (that._isUnloaded) return;
        console.log('云端加载工人失败，使用本地数据', err);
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
