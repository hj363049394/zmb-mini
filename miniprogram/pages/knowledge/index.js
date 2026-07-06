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
    items: []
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
    this.setData({ currentTrade: trade, items: knowledgeItems });
  },

  switchTrade: function(e) {
    this.loadTrade(e.currentTarget.dataset.trade);
  },

  goToDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/knowledge/detail?id=' + id + '&trade=' + this.data.currentTrade });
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
