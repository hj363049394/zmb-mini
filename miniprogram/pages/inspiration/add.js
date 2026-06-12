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
    source: ''
  },

  onLoad: function() {
    this.initStageOptions();
  },

  initStageOptions: function() {
    var stages = stagesData.stages;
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

  save: function() {
    if (!this.data.stage) {
      wx.showToast({ title: '请选择阶段', icon: 'none' });
      return;
    }
    if (this.data.images.length === 0) {
      wx.showToast({ title: '请上传至少1张图片', icon: 'none' });
      return;
    }

    var saved = wx.getStorageSync('inspirations');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }

    var newInsp = {
      id: 'insp_' + Date.now(),
      stage: this.data.stage,
      stageName: this.data.stageName,
      images: this.data.images,
      note: this.data.note,
      source: this.data.source,
      createTime: Date.now()
    };

    list.unshift(newInsp);
    wx.setStorageSync('inspirations', JSON.stringify(list));
    wx.showToast({ title: '保存成功', icon: 'success' });

    // 同步到云端
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('inspiration', {
        action: 'add',
        openid: openid,
        data: {
          subId: newInsp.stage,
          images: newInsp.images || [],
          note: newInsp.note,
          source: newInsp.source
        }
      }).then(function(res) {
        console.log('灵感图已同步到云端', res);
      }).catch(function(err) {
        console.log('灵感图同步失败', err);
      });
    }

    setTimeout(function() {
      wx.navigateBack();
    }, 1000);
  }
});
