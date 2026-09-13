var knowledgeProducts = require('../../data/knowledgeProducts.js');
var downloadConfig = require('../../config/download.js');

Page({
  data: {
    categoryId: 0,
    categoryName: '',
    productId: '',
    // 已购状态（已购才显示「下载PDF」按钮）
    purchased: false,
    purchasedUnlockType: null,
    coveredBy: null,
    downloadComingSoon: !!downloadConfig.DOWNLOAD_COMING_SOON,
    // 加载状态：loading 正在加载 | ready 准备好可阅读 | error 加载失败
    loadStatus: 'loading',
    loadProgress: 0,
    downloading: false
  },

  onLoad: function (options) {
    var categoryId = parseInt(options.categoryId, 10) || 0;
    var categoryName = options.name ? decodeURIComponent(options.name) : '';

    if (!categoryName) {
      var product = knowledgeProducts.getProductByCategory(categoryId);
      if (product) categoryName = product.name;
    }

    var productId = categoryId === 0 ? 'knowledge_all' : ('knowledge_cat_' + categoryId);

    this.setData({
      categoryId: categoryId,
      categoryName: categoryName,
      productId: productId
    });

    wx.setNavigationBarTitle({ title: categoryName || '在线阅读' });

    // 查询已购状态（决定是否显示「下载PDF」按钮）
    this.checkPurchaseStatus();

    // 自动开始加载 PDF（调云函数 read 模式 → downloadFile → openDocument）
    this.startReading();
  },

  // 查询已购状态
  checkPurchaseStatus: function () {
    if (!this.data.productId) return;
    if (this.data.downloadComingSoon) return;
    var app = getApp();
    if (app.globalData.cloudAvailable === false) return;

    var self = this;
    var productId = this.data.productId;
    app.callCloudFunction('checkPurchase', { productId: productId }).then(function (res) {
      if (res && res.success && res.purchased) {
        self.setData({
          purchased: true,
          purchasedUnlockType: res.unlockType,
          coveredBy: res.coveredBy || null
        });
      } else {
        self.setData({ purchased: false, purchasedUnlockType: null, coveredBy: null });
      }
    }).catch(function (err) {
      console.warn('[pdf-reader] 查询购买状态失败:', err);
    });
  },

  // 开始在线阅读：云函数 mode=read → downloadFile → openDocument
  startReading: function () {
    var self = this;
    this.setData({ loadStatus: 'loading', loadProgress: 0 });

    var app = getApp();
    if (app.globalData.cloudAvailable === false) {
      self.setData({ loadStatus: 'error' });
      return;
    }

    // 1. 调云函数拿 OSS PDF URL（mode=read，免费，无需付费校验）
    app.callCloudFunction('createDownloadUrl', {
      productId: this.data.productId,
      mode: 'read'
    }).then(function (res) {
      if (!res || !res.success) {
        wx.showToast({ title: (res && res.message) || '加载失败', icon: 'none' });
        self.setData({ loadStatus: 'error' });
        return;
      }
      // 2. downloadFile 下载到临时路径
      return self._downloadFile(res.url);
    }).then(function (tempPath) {
      if (!tempPath) return;
      // 3. openDocument 调起系统 PDF 阅读器（showMenu=false，无法保存/转发）
      self.setData({ loadStatus: 'ready' });
      return self._openDocument(tempPath);
    }).catch(function (err) {
      console.error('[pdf-reader] 阅读加载失败:', err);
      self.setData({ loadStatus: 'error' });
    });
  },

  // 下载文件到临时路径（带进度回调）
  _downloadFile: function (url) {
    var self = this;
    return new Promise(function (resolve, reject) {
      var task = wx.downloadFile({
        url: url,
        success: function (res) {
          if (res.statusCode !== 200) {
            wx.showToast({ title: '文件下载失败', icon: 'none' });
            reject(new Error('下载状态码 ' + res.statusCode));
            return;
          }
          resolve(res.tempFilePath);
        },
        fail: function (e) {
          wx.showToast({ title: '下载文件失败', icon: 'none' });
          reject(e);
        }
      });

      // 下载进度
      if (task && task.onProgressUpdate) {
        task.onProgressUpdate(function (p) {
          self.setData({ loadProgress: p.progress });
        });
      }
    });
  },

  // 调起系统 PDF 阅读器（showMenu=false，免费用户无法保存/转发）
  _openDocument: function (tempPath) {
    return new Promise(function (resolve, reject) {
      wx.openDocument({
        filePath: tempPath,
        fileType: 'pdf',
        showMenu: false,   // 关键：免费阅读不显示转发/保存菜单
        success: function () { resolve(); },
        fail: function (e) {
          wx.showToast({ title: '打开文件失败', icon: 'none' });
          reject(e);
        }
      });
    });
  },

  // 重试加载
  onRetry: function () {
    this.startReading();
  },

  // 返回知识库首页（ready 状态下用户主动点击，或 openDocument 回调后兜底）
  onBackToKnowledge: function () {
    var pages = getCurrentPages();
    // 优先返回上一页（来源可能是 knowledge/index 或 list）
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/knowledge/index' });
    }
  },

  // 付费下载 PDF 文件（已购走云函数 download 模式，未购打开支付面板）
  onDownload: function () {
    if (this.data.downloadComingSoon) {
      wx.showToast({ title: '下载功能即将开放', icon: 'none' });
      return;
    }
    if (this.data.downloading) return;

    if (!this.data.purchased) {
      var panel = this.selectComponent('#downloadPanel');
      if (panel) {
        panel.setData({
          productId: this.data.productId,
          productName: this.data.categoryName,
          categoryId: this.data.categoryId
        });
        panel.show({
          purchased: false,
          unlockType: null,
          transactionId: '',
          coveredBy: null
        });
        return;
      }
      wx.showToast({ title: '请先付费解锁', icon: 'none' });
      return;
    }

    // 已购 → 调云函数 download 模式 → 下载打开（showMenu=true，可保存/转发）
    var self = this;
    this.setData({ downloading: true });
    var app = getApp();
    app.callCloudFunction('createDownloadUrl', {
      productId: this.data.productId,
      mode: 'download',
      unlockType: 'paid'
    }).then(function (res) {
      if (!res || !res.success) {
        wx.showToast({ title: (res && res.message) || '下载失败', icon: 'none' });
        return;
      }
      return self._downloadAndSave(res.url);
    }).catch(function (err) {
      console.error('[pdf-reader] 下载失败:', err);
      wx.showToast({ title: '下载失败，请重试', icon: 'none' });
    }).then(function () {
      self.setData({ downloading: false });
    });
  },

  // 付费下载：showMenu=true，可保存到设备/转发
  _downloadAndSave: function (url) {
    return new Promise(function (resolve, reject) {
      wx.downloadFile({
        url: url,
        success: function (res) {
          if (res.statusCode !== 200) {
            wx.showToast({ title: '文件下载失败', icon: 'none' });
            reject(new Error('下载状态码 ' + res.statusCode));
            return;
          }
          wx.openDocument({
            filePath: res.tempFilePath,
            fileType: 'pdf',
            showMenu: true,   // 付费下载：可保存/转发
            success: function () { resolve(); },
            fail: function (e) {
              wx.showToast({ title: '打开文件失败', icon: 'none' });
              reject(e);
            }
          });
        },
        fail: function (e) {
          wx.showToast({ title: '下载文件失败', icon: 'none' });
          reject(e);
        }
      });
    });
  },

  // 下载面板支付完成回调
  onPanelPurchased: function (e) {
    this.setData({ purchased: true, purchasedUnlockType: 'paid' });
    wx.showToast({ title: '解锁成功', icon: 'success' });
  }
});
