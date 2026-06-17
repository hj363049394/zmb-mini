Page({
  data: {
    type: 'worker',
    typeOptions: ['工人', '商家'],
    typeIndex: 0,
    name: '',
    namePlaceholder: '请输入工人姓名',
    tradeLabel: '工种',
    tradeOptions: ['水电', '防水', '瓦工', '木工', '油漆', '安装', '其他'],
    merchantTradeOptions: ['瓷砖', '橱柜', '灯具', '卫浴', '门窗', '地板', '涂料', '其他'],
    tradeIndex: -1,
    trade: '',
    phone: '',
    sourceOptions: ['朋友推荐', '网上找', '装修群', '其他'],
    merchantSourceOptions: ['朋友推荐', '网上找', '装修群', '门店', '其他'],
    sourceIndex: -1,
    source: '',
    price: '',
    note: '',
    images: []
  },

  onLoad: function(options) {
    if (options && options.type === 'merchant') {
      this.setData({
        type: 'merchant',
        typeIndex: 1,
        namePlaceholder: '请输入商家/店名',
        tradeLabel: '品类',
        sourceOptions: ['朋友推荐', '网上找', '装修群', '门店', '其他']
      });
    }
  },

  bindTypeChange: function(e) {
    var idx = e.detail.value;
    var isMerchant = idx === 1;
    this.setData({
      typeIndex: idx,
      type: isMerchant ? 'merchant' : 'worker',
      namePlaceholder: isMerchant ? '请输入商家/店名' : '请输入工人姓名',
      tradeLabel: isMerchant ? '品类' : '工种',
      tradeIndex: -1,
      trade: '',
      sourceIndex: -1,
      source: '',
      sourceOptions: isMerchant ? this.data.merchantSourceOptions : ['朋友推荐', '网上找', '装修群', '其他']
    });
  },

  bindNameInput: function(e) {
    this.setData({ name: e.detail.value });
  },

  bindTradeChange: function(e) {
    var idx = e.detail.value;
    var options = this.data.type === 'merchant' ? this.data.merchantTradeOptions : this.data.tradeOptions;
    this.setData({
      tradeIndex: idx,
      trade: options[idx]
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
      wx.showToast({ title: this.data.type === 'merchant' ? '请输入商家名称' : '请输入姓名', icon: 'none' });
      return;
    }
    if (!this.data.trade) {
      wx.showToast({ title: this.data.type === 'merchant' ? '请选择品类' : '请选择工种', icon: 'none' });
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

    var isMerchant = this.data.type === 'merchant';
    var newWorker = {
      id: (isMerchant ? 'merchant_' : 'worker_') + Date.now(),
      type: this.data.type,
      name: this.data.name.trim(),
      trade: this.data.trade,
      phone: this.data.phone.trim(),
      source: this.data.source,
      price: this.data.price.trim(),
      note: this.data.note.trim(),
      images: this.data.images,
      rating: 0,
      status: isMerchant ? 'selected' : 'candidate',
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
          relatedStages: newWorker.stages || [],
          type: newWorker.type
        }
      }).then(function(res) {
        console.log('信息已同步到云端', res);
      }).catch(function(err) {
        console.log('信息同步失败', err);
      });
    }

    setTimeout(function() {
      wx.navigateBack();
    }, 1000);
  }
});
