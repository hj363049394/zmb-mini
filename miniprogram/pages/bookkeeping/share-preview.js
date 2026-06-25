Page({
  data: {
    imagePath: '',
    saving: false
  },

  onLoad: function (options) {
    if (options.path) {
      this.setData({ imagePath: decodeURIComponent(options.path) });
    } else {
      wx.showToast({ title: '图片加载失败', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1500);
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  goBack: function () {
    wx.navigateBack();
  },

  onSaveToAlbum: function () {
    var that = this;
    if (that.data.saving) return;
    that.setData({ saving: true });

    wx.saveImageToPhotosAlbum({
      filePath: that.data.imagePath,
      success: function () {
        that.setData({ saving: false });
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail: function (err) {
        that.setData({ saving: false });
        if (err.errMsg && (err.errMsg.indexOf('auth') !== -1 || err.errMsg.indexOf('deny') !== -1)) {
          wx.showModal({
            title: '需要授权',
            content: '请允许保存图片到相册，以便保存分享图',
            confirmText: '去设置',
            success: function (res) {
              if (res.confirm) {
                wx.openSetting();
              }
            }
          });
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' });
        }
      }
    });
  },

  onShareToFriend: function () {
    return {
      title: '我的装修花费一览 - 装明白',
      path: '/pages/bookkeeping/index',
      imageUrl: this.data.imagePath
    };
  },

  onPreviewImage: function () {
    if (this.data.imagePath) {
      wx.previewImage({
        current: this.data.imagePath,
        urls: [this.data.imagePath]
      });
    }
  }
});
