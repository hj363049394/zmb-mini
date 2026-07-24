// 知识库 PDF 下载面板组件（免费版）
// 用法：<download-panel product-id="{{product.id}}" product-name="{{product.name}}" category-id="{{product.categoryId}}" />
var knowledgeProducts = require('../../data/knowledgeProducts.js');

Component({
  properties: {
    // 商品ID，如 'knowledge_cat_1'
    productId: {
      type: String,
      value: ''
    },
    // 商品名称
    productName: {
      type: String,
      value: ''
    },
    // 分类ID，用于兜底查找商品
    categoryId: {
      type: Number,
      value: 0
    }
  },

  data: {
    downloading: false,
    showPanel: false
  },

  methods: {
    // 显示下载面板
    show: function () {
      this.setData({ showPanel: true });
    },

    // 隐藏下载面板
    hide: function () {
      this.setData({ showPanel: false });
    },

    // 点击遮罩关闭
    onMaskTap: function () {
      this.hide();
    },

    // 阻止冒泡
    noop: function () {},

    // 解析当前商品信息（优先用传入的 productId，其次用 categoryId 查找）
    resolveProduct: function () {
      var pid = this.data.productId;
      if (!pid && this.data.categoryId) {
        var p = knowledgeProducts.getProductByCategory(this.data.categoryId);
        if (p) {
          pid = p.id;
          this.setData({ productId: pid, productName: p.name });
        }
      }
      return pid;
    },

    // 执行下载
    onDownload: function () {
      if (this.data.downloading) return;

      var productId = this.resolveProduct();
      if (!productId) {
        wx.showToast({ title: '商品信息异常', icon: 'none' });
        return;
      }

      var app = getApp();
      // 云开发不可用时的兜底（开发环境）
      if (app.globalData.cloudAvailable === false) {
        wx.showModal({
          title: '提示',
          content: '云开发不可用，请在正式环境中使用下载功能',
          showCancel: false
        });
        return;
      }

      this.setData({ downloading: true });

      var self = this;
      var productName = this.data.productName || '知识库资料';

      // 第一步：获取下载URL
      app.callCloudFunction('createDownloadUrl', { productId: productId }).then(function (res) {
        if (!res || !res.success || !res.url) {
          self.setData({ downloading: false });
          wx.showToast({ title: (res && res.message) || '获取下载链接失败', icon: 'none' });
          return;
        }

        var fileUrl = res.url;

        // 第二步：记录下载行为（异步，不阻塞下载）
        app.callCloudFunction('recordDownload', {
          productId: productId,
          productName: productName
        }).catch(function () { /* 记录失败不影响下载 */ });

        // 第三步：下载PDF文件
        return self.downloadAndOpenPdf(fileUrl);
      }).then(function () {
        self.setData({ downloading: false });
        self.hide();
      }).catch(function (err) {
        console.error('下载失败:', err);
        self.setData({ downloading: false });
        wx.showToast({ title: '下载失败，请重试', icon: 'none' });
      });
    },

    // 下载PDF并打开预览
    downloadAndOpenPdf: function (url) {
      return new Promise(function (resolve, reject) {
        wx.showLoading({ title: '下载中...', mask: true });
        wx.downloadFile({
          url: url,
          success: function (res) {
            wx.hideLoading();
            if (res.statusCode === 200) {
              var filePath = res.tempFilePath;
              // 打开PDF文档预览
              wx.openDocument({
                filePath: filePath,
                fileType: 'pdf',
                showMenu: true,  // 允许用户通过右上角菜单转发/保存
                success: function () {
                  resolve();
                },
                fail: function (err) {
                  console.error('打开文档失败:', err);
                  wx.showToast({ title: '打开文档失败', icon: 'none' });
                  resolve(); // 打开失败也算下载完成，不阻断流程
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
