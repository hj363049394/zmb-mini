// 知识库 PDF 下载面板组件（付费 + 广告解锁双选项版）
// 用法：<download-panel product-id="{{product.id}}" product-name="{{product.name}}" category-id="{{product.categoryId}}" />
var knowledgeProducts = require('../../data/knowledgeProducts.js');

// 激励视频广告单元 ID（企业主体审核通过后在小程序后台创建，此处为占位）
var REWARDED_AD_UNIT_ID = 'adunit-xxxxxxxxxxxxxxxxxx';

Component({
  properties: {
    productId: { type: String, value: '' },
    productName: { type: String, value: '' },
    categoryId: { type: Number, value: 0 }
  },

  data: {
    showPanel: false,
    downloading: false,
    paying: false,
    // 商品配置
    product: null,
    priceLabel: '',
    unlockMode: 'both', // 'both' / 'paid_only' / 'free'
    // 广告
    rewardedAd: null,
    adLoading: false
  },

  lifetimes: {
    detached: function () {
      // 组件销毁时释放广告实例
      if (this.data.rewardedAd) {
        this.data.rewardedAd.destroy && this.data.rewardedAd.destroy();
      }
    }
  },

  methods: {
    show: function () {
      this.resolveProduct();
      this.setData({ showPanel: true });
    },

    hide: function () {
      this.setData({ showPanel: false });
    },

    onMaskTap: function () { this.hide(); },
    noop: function () {},

    // 解析当前商品信息并设置面板展示数据
    resolveProduct: function () {
      var pid = this.data.productId;
      var product = null;
      if (pid) {
        product = knowledgeProducts.getProductById(pid);
      }
      if (!product && this.data.categoryId !== undefined) {
        product = knowledgeProducts.getProductByCategory(this.data.categoryId);
        if (product) {
          pid = product.id;
          this.setData({ productId: pid, productName: product.name });
        }
      }
      if (product) {
        this.setData({
          product: product,
          priceLabel: product.price > 0 ? product.price + ' 元' : '免费',
          unlockMode: product.unlock || 'free'
        });
      }
      return pid;
    },

    // ===== 付费解锁 =====
    onPaidDownload: function () {
      if (this.data.paying) return;
      var product = this.data.product;
      if (!product) {
        wx.showToast({ title: '商品信息异常', icon: 'none' });
        return;
      }
      var app = getApp();
      if (app.globalData.cloudAvailable === false) {
        wx.showModal({
          title: '提示',
          content: '云开发不可用，请在正式环境中使用下载功能',
          showCancel: false
        });
        return;
      }

      // 检测虚拟支付能力
      if (!wx.requestVirtualPayment) {
        wx.showModal({
          title: '暂不支持付费',
          content: '当前微信版本不支持虚拟支付，请升级微信版本或使用「看广告免费下载」',
          showCancel: false
        });
        return;
      }

      this.setData({ paying: true });
      var self = this;

      // 第一步：创建虚拟支付订单
      app.callCloudFunction('createVirtualPaymentOrder', {
        productId: product.id,
        productName: product.name,
        amount: Math.round(product.price * 100) // 元 → 分
      }).then(function (orderRes) {
        if (!orderRes || !orderRes.success || !orderRes.paymentParams) {
          self.setData({ paying: false });
          wx.showToast({ title: (orderRes && orderRes.message) || '创建订单失败', icon: 'none' });
          return;
        }

        // 第二步：调起虚拟支付
        return new Promise(function (resolve, reject) {
          wx.requestVirtualPayment({
            signData: orderRes.paymentParams.signData,
            signature: orderRes.paymentParams.signature,
            mode: orderRes.paymentParams.mode || 'short_series_goods',
            success: function (payRes) {
              resolve({ transactionId: payRes.transactionId || '', orderRes: orderRes });
            },
            fail: function (err) {
              reject(err);
            }
          });
        });
      }).then(function (payResult) {
        // 第三步：云函数验签 + 写入 purchase_records
        return app.callCloudFunction('verifyVirtualPayment', {
          productId: product.id,
          transactionId: payResult.transactionId,
          orderId: payResult.orderRes.orderId
        }).then(function (verifyRes) {
          if (!verifyRes || !verifyRes.success) {
            throw new Error(verifyRes && verifyRes.message || '支付校验失败');
          }
          return payResult.transactionId;
        });
      }).then(function (transactionId) {
        self.setData({ paying: false });
        // 第四步：获取下载链接（带付费校验）
        self.doDownload(product, 'paid', { transactionId: transactionId });
      }).catch(function (err) {
        console.error('[download-panel] 付费流程失败:', err);
        self.setData({ paying: false });
        // 用户取消支付不算错误
        if (err && err.errMsg && err.errMsg.indexOf('cancel') > -1) {
          return;
        }
        wx.showToast({ title: '支付失败，请重试', icon: 'none' });
      });
    },

    // ===== 广告解锁 =====
    onAdDownload: function () {
      if (this.data.adLoading) return;
      var product = this.data.product;
      if (!product) {
        wx.showToast({ title: '商品信息异常', icon: 'none' });
        return;
      }
      if (product.unlock === 'paid_only') {
        wx.showToast({ title: '该合集仅支持付费解锁', icon: 'none' });
        return;
      }

      var app = getApp();
      if (app.globalData.cloudAvailable === false) {
        wx.showModal({
          title: '提示',
          content: '云开发不可用，请在正式环境中使用下载功能',
          showCancel: false
        });
        return;
      }

      // 检测激励视频能力
      if (!wx.createRewardedVideoAd) {
        wx.showModal({
          title: '暂不支持',
          content: '当前微信版本不支持激励视频，请升级微信版本或使用付费解锁',
          showCancel: false
        });
        return;
      }

      this.setData({ adLoading: true });
      var self = this;

      // 创建/复用广告实例
      if (!this.data.rewardedAd) {
        try {
          this.data.rewardedAd = wx.createRewardedVideoAd({ adUnitId: REWARDED_AD_UNIT_ID });
        } catch (e) {
          this.setData({ adLoading: false });
          wx.showToast({ title: '广告组件加载失败', icon: 'none' });
          return;
        }
      }

      var ad = this.data.rewardedAd;
      var onCloseHandler = function (res) {
        if (res && res.isEnded) {
          // 观看完整，调云函数记录解锁
          self.recordAdAndDownload(product);
        } else {
          // 中途关闭
          self.setData({ adLoading: false });
          wx.showModal({
            title: '未观看完整',
            content: '需要观看完整视频才能解锁下载，是否重新观看？',
            confirmText: '重新观看',
            cancelText: '不了',
            success: function (modalRes) {
              if (modalRes.confirm) {
                self.onAdDownload();
              }
            }
          });
        }
        ad.offClose && ad.offClose(onCloseHandler);
      };

      ad.onClose && ad.onClose(onCloseHandler);

      // 展示广告
      ad.show().catch(function () {
        // 失败重试一次
        ad.load().then(function () {
          return ad.show();
        }).catch(function (err) {
          console.error('[download-panel] 广告展示失败:', err);
          self.setData({ adLoading: false });
          wx.showToast({ title: '广告加载失败，请稍后重试', icon: 'none' });
        });
      });
    },

    // 记录广告解锁并下载
    recordAdAndDownload: function (product) {
      var self = this;
      var app = getApp();
      app.callCloudFunction('recordAdUnlock', {
        productId: product.id,
        productName: product.name
      }).then(function (res) {
        if (!res || !res.success) {
          self.setData({ adLoading: false });
          wx.showToast({ title: (res && res.message) || '广告解锁失败', icon: 'none' });
          return;
        }
        self.setData({ adLoading: false });
        // 获取下载链接（带广告校验）
        self.doDownload(product, 'ad', { adToken: res.adToken });
      }).catch(function (err) {
        console.error('[download-panel] 记录广告解锁失败:', err);
        self.setData({ adLoading: false });
        wx.showToast({ title: '广告解锁失败，请重试', icon: 'none' });
      });
    },

    // ===== 统一下载流程 =====
    doDownload: function (product, unlockType, extra) {
      if (this.data.downloading) return;
      this.setData({ downloading: true });
      var self = this;
      var app = getApp();

      var params = {
        productId: product.id,
        unlockType: unlockType
      };
      if (extra && extra.transactionId) params.transactionId = extra.transactionId;
      if (extra && extra.adToken) params.adToken = extra.adToken;

      app.callCloudFunction('createDownloadUrl', params).then(function (res) {
        if (!res || !res.success || !res.url) {
          self.setData({ downloading: false });
          wx.showToast({ title: (res && res.message) || '获取下载链接失败', icon: 'none' });
          return;
        }

        // 记录下载行为（异步，不阻塞）
        app.callCloudFunction('recordDownload', {
          productId: product.id,
          productName: product.name
        }).catch(function () {});

        return self.downloadAndOpenPdf(res.url);
      }).then(function () {
        self.setData({ downloading: false });
        self.hide();
      }).catch(function (err) {
        console.error('[download-panel] 下载失败:', err);
        self.setData({ downloading: false });
        wx.showToast({ title: '下载失败，请重试', icon: 'none' });
      });
    },

    downloadAndOpenPdf: function (url) {
      return new Promise(function (resolve, reject) {
        wx.showLoading({ title: '下载中...', mask: true });
        wx.downloadFile({
          url: url,
          success: function (res) {
            wx.hideLoading();
            if (res.statusCode === 200) {
              var filePath = res.tempFilePath;
              wx.openDocument({
                filePath: filePath,
                fileType: 'pdf',
                showMenu: true,
                success: function () { resolve(); },
                fail: function (err) {
                  console.error('打开文档失败:', err);
                  wx.showToast({ title: '打开文档失败', icon: 'none' });
                  resolve();
                }
              });
            } else {
              wx.showToast({ title: '下载失败（' + res.statusCode + '）', icon: 'none' });
              reject(new Error('download status ' + res.statusCode));
            }
          },
          fail: function (err) {
            wx.hideLoading();
            console.error('下载文件失败:', err);
            wx.showToast({ title: '网络异常，下载失败', icon: 'none' });
            reject(err);
          }
        });
      });
    }
  }
});
