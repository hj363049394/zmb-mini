Page({
  data: {
    type: 'worker',
    typeOptions: ['工人', '商家'],
    typeIndex: 0,
    name: '',
    namePlaceholder: '请输入工人姓名',
    tradeLabel: '工种',
    tradeOptions: ['水电', '防水', '瓦工', '木工', '油漆', '安装', '其他'],
    partialTradeOptions: ['水电', '防水', '瓦工', '局部拆除', '成品保护', '安装', '其他'],
    luxuryTradeOptions: ['软装设计', '窗帘安装', '家具组装', '灯具更换', '卫浴更换', '其他'],
    merchantTradeOptions: ['瓷砖', '橱柜', '灯具', '卫浴', '门窗', '地板', '涂料', '其他'],
    luxuryMerchantTradeOptions: ['家具', '窗帘', '灯具', '卫浴', '墙纸', '智能家居', '软装', '其他'],
    tradeIndex: -1,
    trade: '',
    phone: '',
    sourceOptions: ['朋友推荐', '网上找', '装修群', '其他'],
    merchantSourceOptions: ['朋友推荐', '网上找', '装修群', '门店', '其他'],
    sourceIndex: -1,
    source: '',
    price: '',
    note: '',
    images: [],
    saving: false
  },

  onLoad: function(options) {
    // 根据装修类型动态设置工种选项
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    if (decorationType === 'partial') {
      this.setData({ tradeOptions: this.data.partialTradeOptions });
    } else if (decorationType === 'luxury') {
      this.setData({
        tradeOptions: this.data.luxuryTradeOptions,
        merchantTradeOptions: this.data.luxuryMerchantTradeOptions
      });
    }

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

  onUnload: function () {
    this._isUnloaded = true;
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

  uploadImages: function() {
    var that = this;
    var images = that.data.images;
    var app = getApp();
    var openid = app.globalData.openid;

    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
      return Promise.resolve(images);
    }

    var uploadPromises = images.map(function(filePath, index) {
      return new Promise(function(resolve, reject) {
        // 仅 cloud:// 才是已上传到云存储的 fileID，可跳过上传
        // 注意：微信开发者工具的本地临时文件路径以 'http://tmp/' 开头，不能误判为已上传 URL，
        // 否则会跳过上传导致另一端图片不显示 + <image> 标签把 'tmp' 当域名解析报 ERR_NAME_NOT_RESOLVED
        if (filePath.indexOf('cloud://') === 0) {
          resolve(filePath);
          return;
        }
        var cloudPath = 'workers/' + Date.now() + '_' + index + '_' + Math.random().toString(36).substr(2, 9) + '.jpg';
        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: filePath,
          success: function(res) {
            if (res && res.fileID && res.fileID.indexOf('cloud://') === 0) {
              resolve(res.fileID);
            } else {
              reject(new Error('上传成功但 fileID 异常: ' + (res && res.fileID)));
            }
          },
          fail: function(err) {
            reject(err);
          }
        });
      });
    });

    return Promise.all(uploadPromises);
  },

  save: function() {
    var that = this;
    if (that.data.saving) return;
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

    that.setData({ saving: true });

    // 文字内容安全检测（name 姓名 + note 备注，防止违规文字入库）
    var app = getApp();
    var openid = app.globalData.openid || '';
    var textToCheck = (that.data.name || '') + ' ' + (that.data.note || '');
    var textCheckPromise;
    if (openid && openid !== 'local_dev_user' && textToCheck.trim()) {
      textCheckPromise = app.callCloudFunction('contentCheck', {
        action: 'checkText',
        content: textToCheck,
        scene: 2,
        openid: openid
      });
    } else {
      textCheckPromise = Promise.resolve({ code: 0 });
    }

    textCheckPromise.then(function(checkResult) {
      if (that._isUnloaded) return Promise.reject('__UNLOADED__');
      if (checkResult && checkResult.code === 1) {
        that.setData({ saving: false });
        wx.showModal({
          title: '内容审核未通过',
          content: checkResult.msg || '文字信息包含违规内容，请修改后重新发布',
          showCancel: false
        });
        return Promise.reject('__CONTENT_CHECK_FAILED__');
      }
      return that.uploadImages();
    }).then(function(cloudImages) {
      if (that._isUnloaded) return;
      // 图片内容安全检测（公开场景必接）
      return getApp().checkImagesContent(cloudImages).then(function(passed) {
        if (that._isUnloaded) return;
        if (!passed) {
          that.setData({ saving: false });
          wx.showModal({
            title: '内容审核未通过',
            content: '图片包含违规信息，请更换后重新上传',
            showCancel: false
          });
          return Promise.reject('__CONTENT_CHECK_FAILED__');
        }
        return cloudImages;
      });
    }).then(function(cloudImages) {
      if (that._isUnloaded) return;
      var isMerchant = that.data.type === 'merchant';
      var newWorker = {
        id: (isMerchant ? 'merchant_' : 'worker_') + Date.now(),
        type: that.data.type,
        name: that.data.name.trim(),
        trade: that.data.trade,
        phone: that.data.phone.trim(),
        source: that.data.source,
        price: that.data.price.trim(),
        note: that.data.note.trim(),
        images: cloudImages,
        rating: 0,
        status: isMerchant ? 'selected' : 'candidate',
        stages: [],
        createTime: Date.now()
      };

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
      list.unshift(newWorker);
      wx.setStorageSync(typePrefix + '_workers', JSON.stringify(list));

      that.setData({ saving: false });
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(function() {
        wx.navigateBack();
      }, 1000);

      // 异步同步到云端（失败不影响本地保存结果，仅打日志）
      // workers 不再走 user_data 同步，直接调用 worker 云函数 add
      var app = getApp();
      var openid = app.globalData.openid;
      if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
        app.callCloudFunction('worker', {
          action: 'add',
          openid: openid,
          data: {
            type: newWorker.type,
            decorationType: typePrefix,
            name: newWorker.name,
            trade: newWorker.trade,
            phone: newWorker.phone,
            source: newWorker.source,
            price: newWorker.price,
            note: newWorker.note,
            images: newWorker.images,
            rating: newWorker.rating,
            status: newWorker.status,
            stages: newWorker.stages
          }
        }).then(function(res) {
          console.log('工人信息已同步到云端', res);
          // 用云端 _id 回填本地记录，保证删除/更新时能匹配云端记录（防重复 + 防删不掉）
          if (res && res.code === 200 && res.data && res.data._id) {
            var savedWorkers = wx.getStorageSync(typePrefix + '_workers');
            var workerList = [];
            if (savedWorkers) {
              try { workerList = JSON.parse(savedWorkers); } catch (e) { workerList = []; }
            }
            for (var i = 0; i < workerList.length; i++) {
              if (workerList[i].id === newWorker.id) {
                workerList[i]._id = res.data._id;
                break;
              }
            }
            wx.setStorageSync(typePrefix + '_workers', JSON.stringify(workerList));
          }
        }).catch(function(err) {
          console.log('工人信息同步失败', err);
        });
      }
    }).catch(function(err) {
      if (that._isUnloaded) return;
      if (err === '__CONTENT_CHECK_FAILED__') return;
      console.error('图片上传失败', err);
      that.setData({ saving: false });
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    });
  }
});
