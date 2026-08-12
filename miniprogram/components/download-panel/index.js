// 知识库 PDF 下载面板组件（纯付费下载版，激励广告已移除）
// 用法：<download-panel product-id="{{product.id}}" product-name="{{product.name}}" category-id="{{product.categoryId}}" />
//
// 支付模式：
//   - 正式模式（MOCK_PAYMENT_ENABLED=false）：虚拟支付 → 验签 → 下载
//   - 模拟模式（MOCK_PAYMENT_ENABLED=true）：确认框 → 直接下载（跳过支付校验）
//   开关位于 config/download.js → MOCK_PAYMENT_ENABLED
//
// 激励广告已于 V2.0 移除，相关代码已注释保留备查
// 如需恢复：取消 onAdDownload / recordAdAndDownload 注释 + config AD_UNLOCK_ENABLED 改 true
var knowledgeProducts = require('../../data/knowledgeProducts.js');
var downloadConfig = require('../../config/download.js');
var phoneAuth = require('../../utils/phone-auth.js');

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
    unlockMode: 'paid_only', // 'paid_only' / 'free'
    // 功能开关（来自 config/download.js）
    paidEnabled: true,
    adEnabled: false, // 激励广告已移除，固定 false
    mockMode: false,
    // 即将开放状态（商户号申请中，按钮灰掉、不显示价格）
    comingSoon: false,
    // 已购状态
    purchased: false,
    purchasedUnlockType: null, // 'paid' / 'mock' / null
    purchasedTransactionId: '',// 已购付费凭证
    // 交叉推荐商品（全工种验收合集）
    crossSellProduct: null
  },

  lifetimes: {
    detached: function () {
      // 激励广告已移除，无需销毁广告实例
    }
  },

  methods: {
    show: function () {
      this.resolveProduct();
      // 同步功能开关到 data，供 wxml 控制显示
      var mockMode = !!downloadConfig.MOCK_PAYMENT_ENABLED;
      var comingSoon = !!downloadConfig.DOWNLOAD_COMING_SOON;
      // 每次打开面板都重置操作状态，避免上次遗留状态或异步回调干扰
      this.setData({
        showPanel: true,
        paidEnabled: !comingSoon && (mockMode || !!downloadConfig.FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED),
        adEnabled: false, // 激励广告已移除
        mockMode: mockMode,
        comingSoon: comingSoon,
        // 重置操作状态
        purchased: false,
        purchasedUnlockType: null,
        purchasedTransactionId: '',
        paying: false,
        downloading: false
      });
      // 即将开放/模拟支付模式下不检查购买状态
      if (!comingSoon && !mockMode) {
        this.checkPurchaseStatus();
      }
    },

    // 即将开放状态下，点击下载按钮的提示
    onComingSoonTap: function () {
      wx.showToast({ title: '下载功能即将开放，敬请期待', icon: 'none' });
    },

    hide: function () {
      this.setData({ showPanel: false });
    },

    onMaskTap: function () { this.hide(); },
    noop: function () {},

    // 解析当前商品信息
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
        // 交叉推荐：当查看的是工种验收标准(cat_1)时，推荐全工种验收合集
        var crossSell = null;
        if (product.id === 'knowledge_cat_1') {
          crossSell = knowledgeProducts.getProductById('knowledge_trade_all');
        }
        this.setData({
          product: product,
          priceLabel: product.price > 0 ? product.price + ' 元' : '免费',
          unlockMode: product.unlock || 'free',
          crossSellProduct: crossSell
        });
      }
      return pid;
    },

    // 检查是否已购买
    checkPurchaseStatus: function () {
      var pid = this.data.productId;
      if (!pid) return;
      var app = getApp();
      if (app.globalData.cloudAvailable === false) return;

      var self = this;
      app.callCloudFunction('checkPurchase', { productId: pid }).then(function (res) {
        // 如果用户已开始支付或正在下载，不要覆盖当前操作状态
        if (self.data.paying || self.data.downloading) return;

        if (res && res.success && res.purchased) {
          var data = {
            purchased: true,
            purchasedUnlockType: res.unlockType
          };
          // 保存付费凭证，供「已购直接下载」使用
          if (res.record && res.record.transactionId) {
            data.purchasedTransactionId = res.record.transactionId;
          }
          self.setData(data);
        } else {
          self.setData({ purchased: false, purchasedUnlockType: null, purchasedTransactionId: '' });
        }
      }).catch(function (err) {
        console.warn('[download-panel] 检查购买状态失败:', err);
      });
    },

    // ===== 已购买：直接下载 =====
    onPurchasedDownload: function () {
      var product = this.data.product;
      if (!product) return;
      var unlockType = this.data.purchasedUnlockType || 'paid';
      // 携带付费凭证，供云函数校验
      var extra = {};
      if (this.data.purchasedTransactionId) extra.transactionId = this.data.purchasedTransactionId;
      this.doDownload(product, unlockType, extra);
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

      var self = this;

      // ===== 模拟支付模式（主体变更前测试用）=====
      if (downloadConfig.MOCK_PAYMENT_ENABLED) {
        // 立即标记 paying，防止 checkPurchaseStatus 异步回调在确认框期间覆盖状态
        self.setData({ paying: true });
        wx.showModal({
          title: '模拟支付确认',
          content: '【测试模式】\n确认支付 ' + product.price + ' 元下载「' + (product.name || '资料') + '」？\n\n（主体变更前模拟支付，实际不扣费）',
          confirmText: '确认支付',
          cancelText: '取消',
          success: function (modalRes) {
            if (modalRes.confirm) {
                // 模拟支付延迟，让用户感知"支付中"
                wx.showLoading({ title: '支付中...', mask: true });
                setTimeout(function () {
                  wx.hideLoading();
                  // 不设置 purchased: true，避免 UI 跳到"已解锁"状态
                  // 下载成功后面板自动关闭；下载失败则停留在付费按钮，用户可重试
                  self.setData({ paying: false });
                  self.doDownload(product, 'mock', {});
                }, 800);
            } else {
              // 用户取消确认，恢复 paying 状态
              self.setData({ paying: false });
            }
          }
        });
        return;
      }

      // ===== 正式虚拟支付流程 =====
      // 功能开关检查
      if (!downloadConfig.FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED) {
        wx.showToast({ title: '付费下载暂未开放', icon: 'none' });
        return;
      }

      // 检测虚拟支付能力
      if (!wx.requestVirtualPayment) {
        wx.showModal({
          title: '暂不支持付费',
          content: '当前微信版本不支持虚拟支付，请升级微信版本',
          showCancel: false
        });
        return;
      }

      this.setData({ paying: true });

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
            mode: orderRes.paymentParams.mode || 'normal_goods',
            success: function (payRes) {
              resolve({ transactionId: payRes.transactionId || '', orderId: orderRes.orderId });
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
          orderId: payResult.orderId
        }).then(function (verifyRes) {
          if (!verifyRes || !verifyRes.success) {
            throw new Error(verifyRes && verifyRes.message || '支付校验失败');
          }
          return payResult.transactionId;
        });
      }).then(function (transactionId) {
        self.setData({ paying: false, purchased: true, purchasedUnlockType: 'paid' });
        // 第四步：获取下载链接（带付费校验）
        self.doDownload(product, 'paid', { transactionId: transactionId });
      }).catch(function (err) {
        console.error('[download-panel] 付费流程失败:', err);
        self.setData({ paying: false });
        if (err && err.errMsg && err.errMsg.indexOf('cancel') > -1) {
          return;
        }
        wx.showToast({ title: '支付失败，请重试', icon: 'none' });
      });
    },

    // ===== 激励广告解锁（已移除，保留代码备查）=====
    // 如需恢复激励广告，取消下方注释并将 config/download.js 中 AD_UNLOCK_ENABLED 改为 true
    //
    // onAdDownload: function () { ... },
    // recordAdAndDownload: function (product) { ... },

    // ===== 交叉推荐：切换到全工种验收合集 =====
    onCrossSellDownload: function () {
      var crossSell = this.data.crossSellProduct;
      if (!crossSell) return;
      this.setData({
        productId: crossSell.id,
        productName: crossSell.name,
        categoryId: crossSell.categoryId,
        product: crossSell,
        priceLabel: crossSell.price + ' 元',
        unlockMode: crossSell.unlock || 'paid_only',
        crossSellProduct: null, // 切换后隐藏交叉推荐
        purchased: false,
        purchasedUnlockType: null,
        purchasedTransactionId: ''
      });
      this.checkPurchaseStatus();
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

      app.callCloudFunction('createDownloadUrl', params).then(function (res) {
        if (!res || !res.success || !res.url) {
          self.setData({ downloading: false });
          wx.showToast({ title: (res && res.message) || '获取下载链接失败', icon: 'none' });
          return;
        }

        // 记录下载行为（异步，模拟支付模式下不记录）
        if (unlockType !== 'mock') {
          app.callCloudFunction('recordDownload', {
            productId: product.id,
            productName: product.name
          }).catch(function () {});
        }

        return self.downloadAndOpenPdf(res.url);
      }).then(function () {
        self.setData({ downloading: false });
        self.hide();
        // 手机号授权引导（A4首次下载 / B5持续下载）
        phoneAuth.checkAndShow(self, 'a4_download_first', { downloadCount: 1 });
        phoneAuth.checkAndShow(self, 'b5_download', { downloadCount: 1 });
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
              wx.openDocument({
                filePath: res.tempFilePath,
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
