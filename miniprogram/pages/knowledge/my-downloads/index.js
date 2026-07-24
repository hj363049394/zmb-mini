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
    // 每次显示时刷新（下载后返回能及时更新）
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
      // 格式化展示
      var list = rawList.map(function (item) {
        return {
          productId: item.product_id || '',
          productName: item.product_name || '未命名资料',
          timeText: self.formatTime(item.download_time)
        };
      });
      self.setData({ loading: false, list: list });
    }).catch(function (err) {
      console.error('加载下载记录失败:', err);
      self.setData({ loading: false, list: [] });
    });
  },

  // 格式化时间戳为可读文本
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

  // 下拉刷新
  onPullDownRefresh: function () {
    var self = this;
    this.loadDownloads();
    setTimeout(function () {
      wx.stopPullDownRefresh();
    }, 500);
  },

  // 点击某条记录，重新下载
  onReDownload: function (e) {
    var productId = e.currentTarget.dataset.productid;
    var productName = e.currentTarget.dataset.productname;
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
    app.callCloudFunction('createDownloadUrl', { productId: productId }).then(function (res) {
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

  // 跳回知识库首页
  goToKnowledge: function () {
    wx.navigateBack();
  }
});
