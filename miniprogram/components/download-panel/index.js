// 知识库 PDF 下载面板组件（纯付费下载版，激励广告已移除）
// 用法：<download-panel product-id="{{product.id}}" product-name="{{product.name}}" category-id="{{product.categoryId}}" />
//
// 面板状态：
//   - checking：正在云端检查购买状态（父页面未传初始状态时，避免闪现错误状态）
//   - purchased：已解锁（单篇购买或合集覆盖），显示"已解锁·立即下载"
//   - 未购：显示"单篇 4.9 元下载"+"合集解锁"双选项
//
// 事件：
//   - triggerEvent('purchased')：面板内支付成功后通知父页面刷新已购状态
//
// 支付模式：
//   - 正式模式（MOCK_PAYMENT_ENABLED=false）：微信支付 → 查单校验 → 下载
//   - 模拟模式（MOCK_PAYMENT_ENABLED=true）：确认框 → 直接下载（跳过支付校验）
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
    checking: false, // 正在云端检查购买状态
    // 商品配置
    product: null,
    priceLabel: '',
    unlockMode: 'paid_only',
    // 功能开关（来自 config/download.js）
    paidEnabled: true,
    mockMode: false,
    // 即将开放状态（商户号申请中，按钮灰掉、不显示价格）
    comingSoon: false,
    // 已购状态
    purchased: false,
    purchasedUnlockType: null, // 'paid' / 'ad' / null
    purchasedTransactionId: '',// 已购付费凭证
    coveredBy: null,            // 被合集解锁时，记录合集 productId（隐藏合集升级选项）
    // 合集升级商品（所有单篇分类均推荐：cat_1→全工种合集，其他→全知识库合集）
    crossSellProduct: null,
    // 正在支付的合集（用于支付按钮态）
    payingCollection: false
  },

  lifetimes: {
    detached: function () {
      // 激励广告已移除，无需销毁广告实例
    }
  },

  methods: {
    // show(options)：父页面可传入已知购买状态，避免面板闪现
    //   options.purchased / options.unlockType / options.transactionId / options.coveredBy
    show: function (options) {
      options = options || {};
      this.resolveProduct();
      // 同步功能开关到 data，供 wxml 控制显示
      var mockMode = !!downloadConfig.MOCK_PAYMENT_ENABLED;
      var comingSoon = !!downloadConfig.DOWNLOAD_COMING_SOON;
      // 父页面传入的初始已购状态（详情页 onLoad 已查询过，直接渲染正确状态）
      var initialPurchased = !!(options.purchased && !mockMode && !comingSoon);
      this.setData({
        showPanel: true,
        paidEnabled: !comingSoon && (mockMode || !!downloadConfig.FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED),
        mockMode: mockMode,
        comingSoon: comingSoon,
        // 重置操作状态
        paying: false,
        payingCollection: false,
        downloading: false,
        checking: false,
        // 初始已购状态（父页面已知则直接用，未知则显示检查中）
        purchased: initialPurchased,
        purchasedUnlockType: initialPurchased ? (options.unlockType || 'paid') : null,
        purchasedTransactionId: initialPurchased ? (options.transactionId || '') : '',
        coveredBy: initialPurchased ? (options.coveredBy || null) : null
      });
      // 父页面未传初始状态时，异步检查（checking 态先渲染，防闪现）
      if (!comingSoon && !mockMode && !initialPurchased) {
        this.setData({ checking: true });
        this.checkPurchaseStatus();
      }
    },

    hide: function () {
      this.setData({ showPanel: false });
    },

    onMaskTap: function () { this.hide(); },
    noop: function () {},

    // 解析当前商品信息 + 合集升级商品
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
        // 合集升级推荐：所有单篇分类都提供合集选项
        //   cat_1（工种验收）→ 全工种验收合集 9.9 元
        //   其他分类 → 全知识库合集 19.9 元
        // 合集自身（knowledge_all / knowledge_trade_all）不推荐
        var crossSell = null;
        if (product.id === 'knowledge_cat_1') {
          crossSell = knowledgeProducts.getProductById('knowledge_trade_all');
        } else if (product.id.indexOf('knowledge_cat_') === 0) {
          crossSell = knowledgeProducts.getProductById('knowledge_all');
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

    // 检查是否已购买（含合集覆盖）
    checkPurchaseStatus: function () {
      var pid = this.data.productId;
      if (!pid) return;
      var app = getApp();
      if (app.globalData.cloudAvailable === false) {
        this.setData({ checking: false });
        return;
      }

      var self = this;
      app.callCloudFunction('checkPurchase', { productId: pid }).then(function (res) {
        // 如果用户已开始支付或正在下载，不要覆盖当前操作状态
        if (self.data.paying || self.data.downloading) return;

        if (res && res.success && res.purchased) {
          var data = {
            checking: false,
            purchased: true,
            purchasedUnlockType: res.unlockType,
            coveredBy: res.coveredBy || null
          };
          // 保存付费凭证，供「已购直接下载」使用
          if (res.record && res.record.transactionId) {
            data.purchasedTransactionId = res.record.transactionId;
          }
          self.setData(data);
        } else {
          self.setData({
            checking: false,
            purchased: false,
            purchasedUnlockType: null,
            purchasedTransactionId: '',
            coveredBy: null
          });
        }
      }).catch(function (err) {
        console.warn('[download-panel] 检查购买状态失败:', err);
        self.setData({ checking: false });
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

    // ===== 付费解锁（单篇）=====
    onPaidDownload: function () {
      this.startPaymentFlow(this.data.product);
    },

    // ===== 付费解锁（合集升级）=====
    onBuyCollection: function () {
      var crossSell = this.data.crossSellProduct;
      if (!crossSell) return;
      this.startPaymentFlow(crossSell);
    },

    // 统一支付流程（单篇 / 合集共用）
    startPaymentFlow: function (product) {
      if (this.data.paying) return;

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
      var isCollection = !!this.data.crossSellProduct && product.id === this.data.crossSellProduct.id;

      // ===== 模拟支付模式（主体变更前测试用）=====
      if (downloadConfig.MOCK_PAYMENT_ENABLED) {
        self.setData({ paying: true });
        wx.showModal({
          title: '模拟支付确认',
          content: '【测试模式】\n确认支付 ' + product.price + ' 元下载「' + (product.name || '资料') + '」？\n\n（主体变更前模拟支付，实际不扣费）',
          confirmText: '确认支付',
          cancelText: '取消',
          success: function (modalRes) {
            if (modalRes.confirm) {
              wx.showLoading({ title: '支付中...', mask: true });
              setTimeout(function () {
                wx.hideLoading();
                self.setData({ paying: false });
                self.doDownload(product, 'mock', {});
              }, 800);
            } else {
              self.setData({ paying: false });
            }
          }
        });
        return;
      }

      // ===== 正式微信支付流程（JSAPI支付）=====
      if (!downloadConfig.FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED) {
        wx.showToast({ title: '付费下载暂未开放', icon: 'none' });
        return;
      }

      if (!wx.requestPayment) {
        wx.showModal({
          title: '暂不支持付费',
          content: '当前应用版本不支持微信支付，请升级应用版本',
          showCancel: false
        });
        return;
      }

      this.setData({ paying: true, payingCollection: isCollection });

      // 第一步：创建微信支付订单（云函数调用V3统一下单API）
      app.callCloudFunction('createVirtualPaymentOrder', {
        productId: product.id,
        productName: product.name,
        amount: Math.round(product.price * 100) // 元 → 分
      }).then(function (orderRes) {
        if (!orderRes || !orderRes.success || !orderRes.paymentParams) {
          self.setData({ paying: false, payingCollection: false });
          wx.showToast({ title: (orderRes && orderRes.message) || '创建订单失败', icon: 'none' });
          return;
        }

        // 第二步：调起微信支付
        var params = orderRes.paymentParams;
        return new Promise(function (resolve, reject) {
          wx.requestPayment({
            timeStamp: params.timeStamp,
            nonceStr: params.nonceStr,
            package: params.package,
            signType: params.signType,
            paySign: params.paySign,
            success: function () {
              resolve({ orderId: orderRes.orderId });
            },
            fail: function (err) {
              reject(err);
            }
          });
        });
      }).then(function (payResult) {
        // 第三步：云函数查询订单状态 + 写入 purchase_records
        return app.callCloudFunction('verifyVirtualPayment', {
          productId: product.id,
          orderId: payResult.orderId
        }).then(function (verifyRes) {
          if (!verifyRes || !verifyRes.success) {
            throw new Error(verifyRes && verifyRes.message || '支付校验失败');
          }
          return verifyRes.transactionId || '';
        });
      }).then(function (transactionId) {
        self.setData({ paying: false, payingCollection: false });
        // 合集支付成功：合集已解锁，隐藏合集卡片并通知父页面
        if (isCollection) {
          self.setData({ crossSellProduct: null });
        }
        self.triggerEvent('purchased', { productId: product.id });
        // 第四步：获取下载链接（带付费校验）
        self.doDownload(product, 'paid', { transactionId: transactionId });
      }).catch(function (err) {
        console.error('[download-panel] 付费流程失败:', err);
        self.setData({ paying: false, payingCollection: false });
        if (err && err.errMsg && err.errMsg.indexOf('cancel') > -1) {
          return;
        }
        wx.showToast({ title: '支付失败，请重试', icon: 'none' });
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
