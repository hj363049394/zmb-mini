var stagesData = require('../../data/stages.js');

Page({
  data: {
    stageOptions: [],
    stageIndex: 0,
    stage: '',
    stageName: '',
    images: [],
    note: '',
    sourceOptions: ['小红书', '抖音', '朋友推荐', '装修群', '其他'],
    sourceIndex: -1,
    source: '',
    saving: false
  },

  onLoad: function() {
    this.initStageOptions();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  initStageOptions: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var options = [];
    for (var i = 0; i < stages.length; i++) {
      var subs = stages[i].sub_stages;
      for (var j = 0; j < subs.length; j++) {
        options.push({ id: subs[j].id, name: subs[j].name });
      }
    }
    this.setData({ stageOptions: options });
  },

  bindStageChange: function(e) {
    var idx = e.detail.value;
    var stage = this.data.stageOptions[idx];
    this.setData({
      stageIndex: idx,
      stage: stage.id,
      stageName: stage.name
    });
  },

  bindSourceChange: function(e) {
    var idx = e.detail.value;
    this.setData({
      sourceIndex: idx,
      source: this.data.sourceOptions[idx]
    });
  },

  bindNoteInput: function(e) {
    this.setData({ note: e.detail.value });
  },

  chooseImage: function() {
    var that = this;
    var remaining = 9 - that.data.images.length;
    if (remaining <= 0) {
      wx.showToast({ title: '最多上传9张图片', icon: 'none' });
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
        if (filePath.indexOf('cloud://') === 0 || filePath.indexOf('http') === 0) {
          resolve(filePath);
          return;
        }
        var cloudPath = 'inspirations/' + Date.now() + '_' + index + '_' + Math.random().toString(36).substr(2, 9) + '.jpg';
        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: filePath,
          success: function(res) {
            resolve(res.fileID);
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
    if (!this.data.stage) {
      wx.showToast({ title: '请选择阶段', icon: 'none' });
      return;
    }
    if (this.data.images.length === 0) {
      wx.showToast({ title: '请上传至少1张图片', icon: 'none' });
      return;
    }

    that.setData({ saving: true });

    that.uploadImages().then(function(cloudImages) {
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

      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
      var app = getApp();
      var openid = app.globalData.openid;
      var isCloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;

      // 云端用户：先写云端，成功后再写本地（避免双写导致重复）
      if (isCloudUser) {
        app.callCloudFunction('inspiration', {
          action: 'add',
          openid: openid,
          data: {
            stage: that.data.stage,
            stageName: that.data.stageName,
            images: cloudImages,
            note: that.data.note,
            source: that.data.source
          }
        }).then(function(res) {
          if (that._isUnloaded) return;
          that.setData({ saving: false });
          if (res && res.code === 200 && res.data && res.data._id) {
            // 用云端 _id 作为本地 id，保证删除时能匹配云端记录
            var newInsp = {
              id: res.data._id,
              _id: res.data._id,
              stage: that.data.stage,
              stageName: that.data.stageName,
              images: cloudImages,
              note: that.data.note,
              source: that.data.source,
              createTime: Date.now()
            };
            var saved = wx.getStorageSync(typePrefix + '_inspirations');
            var list = [];
            if (saved) {
              try { list = JSON.parse(saved); } catch (e) { list = []; }
            }
            list.unshift(newInsp);
            wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
            getApp().pushAllToCloud();
            wx.showToast({ title: '保存成功', icon: 'success' });
            setTimeout(function() { wx.navigateBack(); }, 1000);
          } else {
            console.error('灵感图云函数返回异常', res);
            wx.showToast({ title: '保存失败：' + (res && res.message ? res.message : '云端异常'), icon: 'none' });
          }
        }).catch(function(err) {
          if (that._isUnloaded) return;
          console.error('灵感图保存失败', err);
          that.setData({ saving: false });
          wx.showToast({ title: '保存失败：' + (err && err.errMsg ? err.errMsg.substring(0, 20) : '网络异常'), icon: 'none' });
        });
      } else {
        // 本地用户：直接写本地
        var localInsp = {
          id: 'insp_' + Date.now(),
          stage: that.data.stage,
          stageName: that.data.stageName,
          images: cloudImages,
          note: that.data.note,
          source: that.data.source,
          createTime: Date.now()
        };
        var localSaved = wx.getStorageSync(typePrefix + '_inspirations');
        var localList = [];
        if (localSaved) {
          try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
        }
        localList.unshift(localInsp);
        wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(localList));
        getApp().pushAllToCloud();
        that.setData({ saving: false });
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(function() { wx.navigateBack(); }, 1000);
      }
    }).catch(function(err) {
      if (that._isUnloaded) return;
      if (err === '__CONTENT_CHECK_FAILED__') return;
      console.error('图片上传/审核失败', err);
      that.setData({ saving: false });
      var msg = '保存失败';
      if (err && err.errMsg) {
        if (err.errMsg.indexOf('cloudPath') >= 0 || err.errMsg.indexOf('upload') >= 0) {
          msg = '图片上传失败，请重试';
        } else if (err.errMsg.indexOf('content') >= 0 || err.errMsg.indexOf('check') >= 0) {
          msg = '内容审核异常，请重试';
        }
      }
      wx.showToast({ title: msg, icon: 'none' });
    });
  }
});
