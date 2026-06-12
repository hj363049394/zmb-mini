var checklistData = require('../../data/checklist.js');

Page({
  data: {
    trade: '水电',
    trades: ['水电', '防水', '瓦工', '木工', '油漆', '安装'],
    tradeIcons: {
      '水电': '💡',
      '防水': '🚿',
      '瓦工': '🧱',
      '木工': '🪚',
      '油漆': '🎨',
      '安装': '🔧'
    },
    groups: []
  },

  onLoad: function(options) {
    var trade = options.trade || '水电';
    this.loadReferenceImages(trade);
  },

  switchTrade: function(e) {
    var trade = e.currentTarget.dataset.trade;
    if (trade === this.data.trade) return;
    this.loadReferenceImages(trade);
  },

  loadReferenceImages: function(trade) {
    var items = checklistData[trade] ? checklistData[trade].items : [];
    var refItems = items.filter(function(item) {
      return item.reference_images && item.reference_images.length > 0;
    }).map(function(item) {
      var images = (item.reference_images || []).map(function(img) {
        return '/images/reference/' + img;
      });
      return {
        id: item.id,
        name: item.name,
        priority: item.priority,
        images: images
      };
    });
    this.setData({
      trade: trade,
      groups: [{ name: trade + '验收', items: refItems }]
    });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    var allUrls = e.currentTarget.dataset.urls || [url];
    wx.previewImage({
      current: url,
      urls: allUrls
    });
  }
});
