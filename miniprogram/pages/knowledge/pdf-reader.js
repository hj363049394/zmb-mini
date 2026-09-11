var knowledgePdfUrls = require('../../data/knowledgePdfUrls.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');
var downloadConfig = require('../../config/download.js');

// pdf.js viewer 托管地址
// 部署完成后的最终 URL 形如：
//   https://{你的云开发静态托管域名}/pdf-viewer/web/viewer.html
// 完成部署后把域名替换为你的真实域名（保留 /pdf-viewer/web/viewer.html 路径）
// 详见 docs/knowledge-pdf-online-deploy.md
var PDF_VIEWER_URL = 'https://cloud1-0dgc2bbbfd63a7319-1432959062.tcloudbaseapp.com/pdf-viewer/web/viewer.html';

Page({
  data: {
    categoryId: 0,
    categoryName: '',
    productId: '',
    pdfViewerSrc: '',
    // 已购状态（已购才显示「下载PDF」按钮）
    purchased: false,
    purchasedUnlockType: null,
    coveredBy: null,
    downloadComingSoon: !!downloadConfig.DOWNLOAD_COMING_SOON,
    downloading: false
  },

  onLoad: function (options) {
    var categoryId = parseInt(options.categoryId, 10) || 0;
    var categoryName = options.name ? decodeURIComponent(options.name) : '';

    // 若未传 name，从商品配置查
    if (!categoryName) {
      var product = knowledgeProducts.getProductByCategory(categoryId);
      if (product) categoryName = product.name;
    }

    var productId = categoryId === 0 ? 'knowledge_all' : ('knowledge_cat_' + categoryId);
    var pdfUrl = knowledgePdfUrls.getPdfUrlByCategoryId(categoryId);

    if (!pdfUrl) {
      wx.showToast({ title: '该资料暂未上传', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1200);
      return;
    }

    // pdf.js viewer 通过 ?file= 参数加载远程 PDF，zoom=page-width 适配手机竖屏
    var viewerSrc = PDF_VIEWER_URL + '?file=' + encodeURIComponent(pdfUrl) + '&zoom=page-width';

    this.setData({
      categoryId: categoryId,
      categoryName: categoryName,
      productId: productId,
      pdfViewerSrc: viewerSrc
    });

    wx.setNavigationBarTitle({ title: categoryName || '在线阅读' });

    // 查询已购状态（决定是否显示「下载PDF」按钮）
    this.checkPurchaseStatus();
  },

  // 查询已购状态（含合集覆盖）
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

  // 下载 PDF 文件（走 createDownloadUrl 云函数鉴权 → wx.downloadFile → wx.openDocument）
  onDownload: function () {
    if (this.data.downloadComingSoon) {
      wx.showToast({ title: '下载功能即将开放', icon: 'none' });
      return;
    }
    if (this.data.downloading) return;

    if (!this.data.purchased) {
      // 未购买 → 打开下载面板走支付流程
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

    // 已购 → 调云函数拿 URL → 下载打开
    var self = this;
    this.setData({ downloading: true });
    var app = getApp();
    app.callCloudFunction('createDownloadUrl', {
      productId: this.data.productId,
      unlockType: 'paid'
    }).then(function (res) {
      if (!res || !res.success) {
        wx.showToast({ title: (res && res.message) || '下载失败', icon: 'none' });
        return;
      }
      return self._downloadAndOpen(res.url);
    }).catch(function (err) {
      console.error('[pdf-reader] 下载失败:', err);
      wx.showToast({ title: '下载失败，请重试', icon: 'none' });
    }).then(function () {
      self.setData({ downloading: false });
    });
  },

  _downloadAndOpen: function (url) {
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
            showMenu: true,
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
