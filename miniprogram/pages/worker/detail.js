Page({
  data: {
    worker: null,
    ratingStars: [1, 2, 3, 4, 5]
  },

  onLoad: function(options) {
    if (options.id) {
      this.loadWorker(options.id);
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadWorker: function(id) {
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
    var worker = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        worker = list[i];
        break;
      }
    }
    if (worker) {
      this.setData({ worker: worker });
    }
  },

  setRating: function(e) {
    var rating = e.currentTarget.dataset.rating;
    var worker = this.data.worker;
    worker.rating = rating;
    worker.ratedAt = Date.now();
    this.setData({ worker: worker });
    this.saveWorker();
  },

  confirmSelect: function() {
    var that = this;
    var worker = that.data.worker;
    var typeLabel = worker.type === 'merchant' ? '合作商家' : '工人';
    wx.showModal({
      title: '确认选择',
      content: '确认选择' + worker.name + '为已选定' + typeLabel + '？',
      confirmColor: '#00B894',
      success: function(res) {
        if (res.confirm) {
          worker.status = 'selected';
          that.setData({ worker: worker });
          that.saveWorker();
          wx.showToast({ title: '已选定', icon: 'success' });
        }
      }
    });
  },

  makeCall: function() {
    var phone = this.data.worker.phone;
    if (!phone) {
      wx.showToast({ title: '暂无联系电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({ phoneNumber: phone });
  },

  editWorker: function() {
    var id = this.data.worker.id;
    wx.navigateTo({ url: '/pages/worker/add?id=' + id });
  },

  deleteWorker: function() {
    // 修复 typePrefix 作用域 bug：与 loadWorker 一致，不带尾下划线
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var that = this;
    var worker = that.data.worker;
    var typeLabel = worker.type === 'merchant' ? '商家信息' : '工人信息';
    wx.showModal({
      title: '确认删除',
      content: '确定要删除该' + typeLabel + '吗？',
      confirmColor: '#D63031',
      success: function(res) {
        if (res.confirm) {
          var id = worker.id;
          var saved = wx.getStorageSync(typePrefix + '_workers');
          var list = [];
          if (saved) {
            try {
              list = JSON.parse(saved);
            } catch (e) {
              list = [];
            }
          }
          list = list.filter(function(item) {
            return item.id !== id;
          });
          wx.setStorageSync(typePrefix + '_workers', JSON.stringify(list));
          getApp().pushAllToCloud();

          var app = getApp();
          var openid = app.globalData.openid;
          if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
            app.callCloudFunction('worker', {
              action: 'delete',
              id: id
            }).then(function(res) {
              console.log('工人信息已从云端删除', res);
            }).catch(function(err) {
              console.log('云端删除失败', err);
            });
          }

          wx.showToast({ title: '已删除', icon: 'success' });
          setTimeout(function() {
            wx.navigateBack();
          }, 1000);
        }
      }
    });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    wx.previewImage({
      current: url,
      urls: this.data.worker.images || []
    });
  },

  saveWorker: function() {
    // 修复 typePrefix 作用域 bug：与 loadWorker 一致，不带尾下划线
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var worker = this.data.worker;
    var saved = wx.getStorageSync(typePrefix + '_workers');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === worker.id) {
        list[i] = worker;
        break;
      }
    }
    wx.setStorageSync(typePrefix + '_workers', JSON.stringify(list));
    getApp().pushAllToCloud();

    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('worker', {
        action: 'update',
        id: worker.id,
        data: {
          rating: worker.rating,
          status: worker.status,
          ratedAt: worker.ratedAt || null
        }
      }).then(function(res) {
        console.log('工人信息已同步到云端', res);
      }).catch(function(err) {
        console.log('工人信息同步失败', err);
      });
    }
  },

  // 分享给朋友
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
