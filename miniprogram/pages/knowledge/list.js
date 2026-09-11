var knowledgeCategories = require('../../data/knowledgeCategories.js');
var knowledgeLoader = require('../../utils/knowledgeLoader.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');
var favorite = require('../../utils/favorite.js');
var downloadConfig = require('../../config/download.js');

// 卷分组映射（与首页 buildGroups 一致）
var VOL_MAP = [
  { volNo: '卷一', volName: '施工实战', ids: [1, 17] },
  { volNo: '卷二', volName: '通用知识', ids: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15] },
  { volNo: '卷三', volName: '进阶专题', ids: [13, 14, 16, 18] }
];
var CN_NUM = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八'];

function getVolByCategoryId(categoryId) {
  for (var i = 0; i < VOL_MAP.length; i++) {
    if (VOL_MAP[i].ids.indexOf(categoryId) !== -1) return VOL_MAP[i];
  }
  return { volNo: '', volName: '' };
}

Page({
  data: {
    categoryId: 0,
    categoryName: '',
    categoryIcon: '',
    categoryColor: '#E85D04',
    categoryDesc: '',
    dataSource: '',
    // 章扉页书本化数据
    volNo: '',
    volName: '',
    chapCn: '',
    // 列表
    items: [],
    filteredItems: [],
    // 搜索
    keyword: '',
    isSearchMode: false,
    // 下载商品
    product: null,
    // 序号补零
    totalCount: 0,
    // 下载功能状态
    downloadComingSoon: !!downloadConfig.DOWNLOAD_COMING_SOON,
    downloadPriceLabel: '',
    // 已购状态（onLoad/onShow 异步查询，含合集覆盖）
    purchased: false,
    purchasedUnlockType: null,
    purchasedTransactionId: '',
    coveredBy: null
  },

  onLoad: function (options) {
    // 支持 categoryId 浏览 或 keyword 搜索
    if (options.keyword) {
      this.initSearchMode(decodeURIComponent(options.keyword));
      return;
    }
    this.initCategoryMode(options);
  },

  // 分类浏览模式
  initCategoryMode: function (options) {
    var categoryId = parseInt(options.categoryId, 10) || 0;
    var categoryName = options.name ? decodeURIComponent(options.name) : '';

    var meta = null;
    for (var i = 0; i < knowledgeCategories.length; i++) {
      if (knowledgeCategories[i].id === categoryId) {
        meta = knowledgeCategories[i];
        break;
      }
    }
    if (!meta) {
      wx.showToast({ title: '分类不存在', icon: 'none' });
      return;
    }

    var product = knowledgeProducts.getProductByCategory(categoryId);
    var items = knowledgeLoader.loadItems(meta);
    // § 编号 + 收藏状态
    var favKeys = favorite.getFavoritedKeys();
    items = items.map(function (it, idx) {
      var secIdx = String(idx + 1).padStart ? String(idx + 1).padStart(2, '0') : (idx + 1 < 10 ? '0' + (idx + 1) : '' + (idx + 1));
      it.no = '§ ' + secIdx;
      it.favKey = it.source + '_' + it.id;
      it.isFavorited = !!favKeys[it.favKey];
      return it;
    });

    var vol = getVolByCategoryId(categoryId);
    this.setData({
      categoryId: categoryId,
      categoryName: meta.name,
      categoryIcon: meta.icon,
      categoryColor: meta.color,
      categoryDesc: meta.desc,
      dataSource: meta.dataSource,
      volNo: vol.volNo,
      volName: vol.volName,
      chapCn: '第' + (CN_NUM[categoryId - 1] || categoryId) + '章',
      items: items,
      filteredItems: items,
      product: product,
      totalCount: items.length,
      downloadPriceLabel: product && product.price > 0 ? product.price + ' 元下载' : '免费下载'
    });

    wx.setNavigationBarTitle({ title: meta.name });

    // 查询已购状态（含合集覆盖），底部按钮据此显示"已解锁"
    this.checkPurchaseStatus();
  },

  // 返回页面时刷新收藏状态（详情页可能改动）
  onShow: function () {
    // 刷新已购状态（面板支付完成后返回场景）
    this.checkPurchaseStatus();
    if (!this.data.items || this.data.items.length === 0) return;
    // 本地即时刷新
    this.refreshFavState();
    // 云端同步后再次刷新（其他端可能改动了收藏）
    var self = this;
    favorite.syncFromCloud().then(function (changed) {
      if (changed) self.refreshFavState();
    });
  },

  // 查询当前商品已购状态（含合集覆盖）
  checkPurchaseStatus: function () {
    if (!this.data.product || !this.data.product.id) return;
    if (this.data.downloadComingSoon) return;
    var app = getApp();
    if (app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction('checkPurchase', { productId: this.data.product.id }).then(function (res) {
      if (res && res.success && res.purchased) {
        self.setData({
          purchased: true,
          purchasedUnlockType: res.unlockType,
          purchasedTransactionId: (res.record && res.record.transactionId) || '',
          coveredBy: res.coveredBy || null
        });
      } else {
        self.setData({
          purchased: false,
          purchasedUnlockType: null,
          purchasedTransactionId: '',
          coveredBy: null
        });
      }
    }).catch(function (err) {
      console.warn('[knowledge-list] 查询购买状态失败:', err);
    });
  },

  // 刷新列表项的收藏状态
  refreshFavState: function () {
    var favKeys = favorite.getFavoritedKeys();
    var items = this.data.items.map(function (it) {
      it.isFavorited = !!favKeys[it.favKey];
      return it;
    });
    var kw = (this.data.keyword || '').trim().toLowerCase();
    var filtered = kw ? items.filter(function (it) {
      var hay = ((it.title || '') + ' ' + (it.summary || '')).toLowerCase();
      return hay.indexOf(kw) !== -1;
    }) : items;
    this.setData({ items: items, filteredItems: filtered });
  },

  // 搜索模式：跨所有大类检索
  initSearchMode: function (keyword) {
    var self = this;
    var results = [];
    var favKeys = favorite.getFavoritedKeys();
    knowledgeCategories.forEach(function (meta) {
      var items = knowledgeLoader.loadItems(meta);
      var lowerKw = keyword.toLowerCase();
      items.forEach(function (it) {
        var hay = ((it.title || '') + ' ' + (it.summary || '') + ' ' + (it.trade || '')).toLowerCase();
        if (hay.indexOf(lowerKw) !== -1) {
          results.push({
            id: it.id,
            title: it.title,
            summary: it.summary,
            priority: it.priority,
            trade: it.trade,
            source: it.source,
            categoryId: meta.id,
            categoryName: meta.name,
            categoryIcon: meta.icon,
            subId: it.subId,
            spaceId: it.spaceId
          });
        }
      });
    });
    results = results.map(function (it, idx) {
      var secIdx = String(idx + 1).padStart ? String(idx + 1).padStart(2, '0') : (idx + 1 < 10 ? '0' + (idx + 1) : '' + (idx + 1));
      it.no = '§ ' + secIdx;
      it.favKey = it.source + '_' + it.id;
      it.isFavorited = !!favKeys[it.favKey];
      return it;
    });
    this.setData({
      keyword: keyword,
      isSearchMode: true,
      categoryName: '搜索结果',
      items: results,
      filteredItems: results,
      totalCount: results.length
    });
    wx.setNavigationBarTitle({ title: '搜索：' + keyword });
  },

  // 面包屑返回目录
  goBack: function () {
    wx.navigateBack({ delta: 1 });
  },

  // 章扉页「在线阅读」→ 进入 PDF 在线阅读页
  readChapter: function () {
    wx.navigateTo({
      url: '/pages/knowledge/pdf-reader?categoryId=' + this.data.categoryId + '&name=' + encodeURIComponent(this.data.categoryName)
    });
  },

  // 列表内二次过滤
  onFilterInput: function (e) {
    var kw = e.detail.value.trim().toLowerCase();
    var filtered = kw ? this.data.items.filter(function (it) {
      var hay = ((it.title || '') + ' ' + (it.summary || '')).toLowerCase();
      return hay.indexOf(kw) !== -1;
    }) : this.data.items;
    this.setData({ keyword: e.detail.value, filteredItems: filtered });
  },

  // 数据源归一化（已提取至 utils/knowledgeLoader.js，多源归一逻辑复用）

  // 跳转详情
  goToDetail: function (e) {
    var ds = e.currentTarget.dataset;
    var url = '/pages/knowledge/detail?source=' + ds.source + '&id=' + encodeURIComponent(ds.id);
    if (ds.trade) url += '&trade=' + encodeURIComponent(ds.trade);
    if (this.data.categoryId) url += '&categoryId=' + this.data.categoryId;
    if (ds.subid) url += '&subId=' + encodeURIComponent(ds.subid);
    if (ds.spaceid) url += '&spaceId=' + encodeURIComponent(ds.spaceid);
    // 搜索模式下使用 item 自身的 categoryId
    if (ds.categoryid) url += '&categoryId=' + ds.categoryid;
    wx.navigateTo({ url: url });
  },

  // 列表内快捷收藏切换（不跳转详情）
  toggleFavorite: function (e) {
    var ds = e.currentTarget.dataset;
    var source = ds.source;
    var id = ds.id;
    var title = ds.title;
    var categoryName = ds.categoryname || this.data.categoryName;
    var categoryId = parseInt(ds.categoryid, 10) || this.data.categoryId;
    var nowFavored = favorite.toggle({
      source: source,
      id: id,
      title: title,
      categoryId: categoryId,
      categoryName: categoryName
    });
    // 局部更新该条状态
    var items = this.data.items.map(function (it) {
      if (it.favKey === source + '_' + id) it.isFavorited = nowFavored;
      return it;
    });
    var filtered = this.data.filteredItems.map(function (it) {
      if (it.favKey === source + '_' + id) it.isFavorited = nowFavored;
      return it;
    });
    this.setData({ items: items, filteredItems: filtered });
    wx.showToast({
      title: nowFavored ? '已收藏' : '已取消收藏',
      icon: 'none',
      duration: 1200
    });
  },

  // 底部固定栏 - 下载
  onDownload: function () {
    // 下载功能即将开放时不响应点击（不弹面板、不显示提示）
    if (this.data.downloadComingSoon) return;
    var panel = this.selectComponent('#downloadPanel');
    if (panel && this.data.product) {
      panel.setData({
        productId: this.data.product.id,
        productName: this.data.product.name,
        categoryId: this.data.product.categoryId
      });
      // 传入已购状态，面板直接渲染正确状态（避免闪现付费界面）
      panel.show({
        purchased: this.data.purchased,
        unlockType: this.data.purchasedUnlockType,
        transactionId: this.data.purchasedTransactionId,
        coveredBy: this.data.coveredBy
      });
    }
  },

  // 面板内支付成功后刷新底部按钮状态
  onPanelPurchased: function () {
    this.checkPurchaseStatus();
  },

  onShareAppMessage: function () {
    return {
      title: '「装明白」' + this.data.categoryName + '知识',
      path: '/pages/knowledge/index'
    };
  }
});
