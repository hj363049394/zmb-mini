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
    var self = this;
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
      if (list[i]._id === id || list[i].id === id) {
        worker = list[i];
        break;
      }
    }
    if (worker) {
      this.setData({ worker: worker });
      return;
    }

    // 本地未找到，从云端加载
    var app = getApp();
    if (app.globalData.openid && app.globalData.openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('worker', {
        action: 'detail',
        id: id,
        openid: app.globalData.openid
      }).then(function(res) {
        if (self._isUnloaded) return;
        if (res.code === 200 && res.data) {
          // 同步 id 字段，便于本地匹配
          res.data.id = res.data._id;
          self.setData({ worker: res.data });
        } else {
          wx.showToast({ title: '记录不存在', icon: 'none' });
          setTimeout(function() { wx.navigateBack(); }, 1000);
        }
      }).catch(function(err) {
        if (self._isUnloaded) return;
        console.error('加载工人详情失败:', err);
        wx.showToast({ title: '加载失败', icon: 'none' });
      });
    } else {
      wx.showToast({ title: '记录不存在', icon: 'none' });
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
          var cloudId = (worker && worker._id) ? worker._id : id;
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
            return item._id !== id && item.id !== id;
          });
          wx.setStorageSync(typePrefix + '_workers', JSON.stringify(list));

          wx.showToast({ title: '已删除', icon: 'success' });
          setTimeout(function() {
            if (that._isUnloaded) return;
            wx.navigateBack();
          }, 1000);

          // 云端删除（失败仅打日志，不回滚本地；下次 loadWorkers 会重新从云端拉取）
          var app = getApp();
          var openid = app.globalData.openid;
          if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false && worker._id) {
            app.callCloudFunction('worker', {
              action: 'delete',
              id: cloudId,
              openid: openid
            }).then(function(r) {
              if (!r || r.code !== 200) {
                console.log('云端删除失败', r);
              }
            }).catch(function(err) {
              console.log('云端删除失败', err);
            });
          }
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
      if (list[i]._id === worker._id || list[i].id === worker.id) {
        list[i] = worker;
        break;
      }
    }
    wx.setStorageSync(typePrefix + '_workers', JSON.stringify(list));

    // 异步更新云端（失败仅打日志，不回滚本地）
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false && worker._id) {
      app.callCloudFunction('worker', {
        action: 'update',
        id: worker._id,
        openid: openid,
        data: {
          rating: worker.rating,
          ratedAt: worker.ratedAt,
          status: worker.status,
          name: worker.name,
          trade: worker.trade,
          phone: worker.phone,
          source: worker.source,
          price: worker.price,
          note: worker.note,
          images: worker.images,
          stages: worker.stages
        }
      }).then(function(res) {
        if (!res || res.code !== 200) {
          console.log('云端更新失败', res);
        }
      }).catch(function(err) {
        console.log('云端更新失败', err);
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
