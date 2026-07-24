var checklistData = require('../../data/checklist.js');

Page({
  data: {
    currentTrade: '水电',
    trades: ['水电', '防水', '瓦工', '木工', '油漆', '安装'],
    tradeIcons: {
      '水电': '💡',
      '防水': '🚿',
      '瓦工': '🧱',
      '木工': '🪚',
      '油漆': '🎨',
      '安装': '🔧'
    },
    items: [],
    // 当前工种对应的下载商品信息（用于工种级下载）
    currentProduct: null
  },

  onLoad: function() {
    this.loadTrade('水电');
  },

  loadTrade: function(trade) {
    var items = checklistData[trade] ? checklistData[trade].items : [];
    var knowledgeItems = items.slice(0, 5).map(function(item) {
      return {
        id: item.id,
        title: item.name,
        desc: item.common_problem || item.desc,
        priority: item.priority,
        inspect_method: item.inspect_method,
        why_core: item.why_core
      };
    });

    // 工种→分类ID映射（工种验收标准大类为 categoryId=1，所有工种共用同一商品）
    var currentProduct = {
      id: 'knowledge_cat_1',
      name: '工种验收标准完整资料',
      categoryId: 1
    };

    this.setData({ currentTrade: trade, items: knowledgeItems, currentProduct: currentProduct });
  },

  switchTrade: function(e) {
    this.loadTrade(e.currentTarget.dataset.trade);
  },

  goToDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/knowledge/detail?id=' + id + '&trade=' + this.data.currentTrade });
  },

  // 跳转到全部分类页（18大类）
  goToCategory: function() {
    wx.navigateTo({ url: '/pages/knowledge/category' });
  },

  // 跳转到我的下载页
  goToMyDownloads: function() {
    wx.navigateTo({ url: '/pages/knowledge/my-downloads/index' });
  },

  // 显示工种级下载面板
  onDownloadTrade: function() {
    var panel = this.selectComponent('#downloadPanel');
    if (panel) {
      panel.setData({
        productId: this.data.currentProduct.id,
        productName: this.data.currentProduct.name,
        categoryId: this.data.currentProduct.categoryId
      });
      panel.show();
    }
  },

  // 显示全量合集下载面板
  onDownloadAll: function() {
    var panel = this.selectComponent('#downloadPanel');
    if (panel) {
      panel.setData({
        productId: 'knowledge_all',
        productName: '全知识库合集（18大类）',
        categoryId: 0
      });
      panel.show();
    }
  },

  onShareAppMessage: function() {
    return {
      title: '「装明白」装修知识库，帮你避开装修坑',
      path: '/pages/knowledge/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」装修知识库，帮你避开装修坑',
      query: ''
    };
  }
});
