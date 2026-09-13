var knowledgeProducts = require('../../data/knowledgeProducts.js');

Page({
  data: {
    categoryId: 0,
    categoryName: '',
    productId: '',
    // 加载状态：loading 正在加载 | ready 准备好可阅读 | error 加载失败
    loadStatus: 'loading',
    loadProgress: 0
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

    // 自动开始加载 PDF（调云函数 read 模式 → downloadFile → openDocument）
    this.startReading();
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
        // mode=read 返回 needPaid → 云函数是旧版，未部署 mode=read 分支
        if (res && res.needPaid) {
          wx.showModal({
            title: '云函数需更新',
            content: '在线阅读功能需要重新部署云函数 createDownloadUrl。请在微信开发者工具中右键 cloudfunctions/createDownloadUrl 文件夹，选择「上传并部署：云端安装依赖」，部署后重试。',
            showCancel: false
          });
        } else {
          wx.showToast({ title: (res && res.message) || '加载失败', icon: 'none' });
        }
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
  }
});
