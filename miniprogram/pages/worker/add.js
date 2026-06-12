Page({
  data: {
    name: '',
    tradeOptions: ['水电', '防水', '瓦工', '木工', '油漆', '安装'],
    tradeIndex: -1,
    trade: '',
    phone: '',
    sourceOptions: ['朋友推荐', '网上找', '装修群', '其他'],
    sourceIndex: -1,
    source: '',
    price: '',
    note: '',
    images: []
  },

  bindNameInput: function(e) {
    this.setData({ name: e.detail.value });
  },

  bindTradeChange: function(e) {
    var idx = e.detail.value;
    this.setData({
      tradeIndex: idx,
      trade: this.data.tradeOptions[idx]
    });
  },

  bindPhoneInput: function(e) {
    this.setData({ phone: e.detail.value });
  },

  bindSourceChange: function(e) {
    var idx = e.detail.value;
    this.setData({
      sourceIndex: idx,
      source: this.data.sourceOptions[idx]
    });
  },

  bindPriceInput: function(e) {
    this.setData({ price: e.detail.value });
  },

  bindNoteInput: function(e) {
    this.setData({ note: e.detail.value });
  },

  chooseImage: function() {
    var that = this;
    var remaining = 6 - that.data.images.length;
    if (remaining <= 0) {
      wx.showToast({ title: '最多上传6张照片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        var newImages = [];
        for (var i = 0; i < res.tempFiles.length; i++) {
          newImages.push(res.tempFiles[i].tempFilePath);
        }
        that.setData({
          images: that.data.images.concat(newImages)
        });
      }
    });
  },

  deleteImage: function(e) {
    var idx = e.currentTarget.dataset.index;
    var images = this.data.images;
    images.splice(idx, 1);
    this.setData({ images: images });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    wx.previewImage({
      current: url,
      urls: this.data.images
    });
  },

  save: function() {
    if (!this.data.name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    if (!this.data.trade) {
      wx.showToast({ title: '请选择工种', icon: 'none' });
      return;
    }
    if (!this.data.phone.trim()) {
      wx.showToast({ title: '请输入联系电话', icon: 'none' });
      return;
    }

    var saved = wx.getStorageSync('workers');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }

    var newWorker = {
      id: 'worker_' + Date.now(),
      name: this.data.name.trim(),
      trade: this.data.trade,
      phone: this.data.phone.trim(),
      source: this.data.source,
      price: this.data.price.trim(),
      note: this.data.note.trim(),
      images: this.data.images,
      rating: 0,
      status: 'candidate',
      stages: [],
      createTime: Date.now()
    };

    list.unshift(newWorker);
    wx.setStorageSync('workers', JSON.stringify(list));
    wx.showToast({ title: '保存成功', icon: 'success' });

    // 同步到云端
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('worker', {
        action: 'add',
        openid: openid,
        data: {
          name: newWorker.name,
          trade: newWorker.trade,
          phone: newWorker.phone,
          source: newWorker.source,
          quotePrice: newWorker.price ? Number(newWorker.price) : 0,
          note: newWorker.note,
          portfolio: newWorker.images || [],
          relatedStages: newWorker.stages || []
        }
      }).then(function(res) {
        console.log('工人信息已同步到云端', res);
      }).catch(function(err) {
        console.log('工人信息同步失败', err);
      });
    }

    setTimeout(function() {
      wx.navigateBack();
    }, 1000);
  }
});
