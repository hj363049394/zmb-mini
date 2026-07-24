var downloadConfig = require('../../../config/download.js');

Page({
  data: {
    list: [],
    loading: true,
    cloudAvailable: true
  },

  onLoad: function () {
    this.loadDownloads();
  },

  onShow: function () {
    this.loadDownloads();
  },

  loadDownloads: function () {
    var app = getApp();
    if (app.globalData.cloudAvailable === false) {
      this.setData({ loading: false, cloudAvailable: false, list: [] });
      return;
    }

    var self = this;
    this.setData({ loading: true });

    app.callCloudFunction('getMyDownloads', {}).then(function (res) {
      if (!res || !res.success) {
        self.setData({ loading: false, list: [] });
        return;
      }
      var rawList = res.list || [];
      var list = rawList.map(function (item) {
        return {
          productId: item.productId || '',
          productName: item.productName || '未命名资料',
          unlockType: item.unlockType || 'free', // paid / ad / free
          unlockTypeLabel: self.formatUnlockType(item.unlockType),
          timeText: self.formatTime(item.unlockTime || item.lastDownloadTime),
          downloadCount: item.downloadCount || 0,
          adToken: item.adToken || '',
          transactionId: item.transactionId || ''
        };
      });
      self.setData({ loading: false, list: list });
    }).catch(function (err) {
      console.error('加载下载记录失败:', err);
      self.setData({ loading: false, list: [] });
    });
  },

  // 格式化解锁方式标签
  formatUnlockType: function (type) {
    if (type === 'paid') return '付费';
    if (type === 'ad') return '广告解锁';
    return '免费';
  },

  formatTime: function (ts) {
    if (!ts) return '';
    var date = new Date(ts);
    var now = new Date();
    var diff = now.getTime() - ts;
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };

    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + '天前';

    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  },

  onPullDownRefresh: function () {
    var self = this;
    this.loadDownloads();
    setTimeout(function () {
      wx.stopPullDownRefresh();
    }, 500);
  },

  // 重新下载（根据原始解锁方式带对应参数）
  onReDownload: function (e) {
    var ds = e.currentTarget.dataset;
    var productId = ds.productid;
    var productName = ds.productname;
    var unlockType = ds.unlocktype || 'free';
    var adToken = ds.adtoken || '';
    var transactionId = ds.transactionid || '';

    if (!productId) return;

    var app = getApp();
    if (app.globalData.cloudAvailable === false) {
      wx.showModal({
        title: '提示',
        content: '云开发不可用，请在正式环境中使用下载功能',
        showCancel: false
      });
      return;
    }

    wx.showLoading({ title: '下载中...', mask: true });

    var params = {
      productId: productId,
      unlockType: unlockType
    };
    if (adToken) params.adToken = adToken;
    if (transactionId) params.transactionId = transactionId;

    app.callCloudFunction('createDownloadUrl', params).then(function (res) {
      wx.hideLoading();
      if (!res || !res.success || !res.url) {
        wx.showToast({ title: (res && res.message) || '获取下载链接失败', icon: 'none' });
        return;
      }
      return new Promise(function (resolve, reject) {
        wx.downloadFile({
          url: res.url,
          success: function (dlRes) {
            if (dlRes.statusCode === 200) {
              wx.openDocument({
                filePath: dlRes.tempFilePath,
                fileType: 'pdf',
                showMenu: true,
                success: resolve,
                fail: function () {
                  wx.showToast({ title: '打开文档失败', icon: 'none' });
                  resolve();
                }
              });
            } else {
              reject(new Error('status ' + dlRes.statusCode));
            }
          },
          fail: reject
        });
      });
    }).catch(function (err) {
      wx.hideLoading();
      console.error('重新下载失败:', err);
      wx.showToast({ title: '下载失败，请重试', icon: 'none' });
    });
  },

  goToKnowledge: function () {
    wx.navigateBack();
  }
});
