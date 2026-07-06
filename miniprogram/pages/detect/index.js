var checklistData = require("../../data/checklist.js");

Page({
  data: {
    trades: [],
  },

  onLoad: function () {
    this.initTrades();
  },

  onShow: function () {
    this.loadTradeStatus();
  },

  initTrades: function () {
    var trades = [];
    for (var name in checklistData) {
      if (checklistData.hasOwnProperty(name)) {
        var data = checklistData[name];
        trades.push({
          name: name,
          icon: data.icon,
          summary: data.summary,
          count: data.items.length,
          checked: false,
          uncheckedCount: 0,
          uncertainCount: 0,
          redCount: 0,
          yellowCount: 0,
          greenCount: 0,
          date: "",
        });
      }
    }
    this.setData({ trades: trades });
  },

  loadTradeStatus: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var allResults = wx.getStorageSync(typePrefix + "_checkResults") || {};
    var trades = this.data.trades;
    for (var i = 0; i < trades.length; i++) {
      var result = allResults[trades[i].name];
      if (result) {
        trades[i].checked = true;
        trades[i].uncheckedCount = result.uncheckedCount || 0;
        trades[i].uncertainCount = result.uncertainCount || 0;
        trades[i].redCount = result.redCount || 0;
        trades[i].yellowCount = result.yellowCount || 0;
        trades[i].greenCount = result.greenCount || 0;
        trades[i].date = result.date || "";
      } else {
        trades[i].checked = false;
        trades[i].uncheckedCount = 0;
        trades[i].uncertainCount = 0;
        trades[i].redCount = 0;
        trades[i].yellowCount = 0;
        trades[i].greenCount = 0;
        trades[i].date = "";
      }
    }
    this.setData({ trades: trades });
  },

  onTradeTap: function (e) {
    var trade = e.currentTarget.dataset.trade;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var allResults = wx.getStorageSync(typePrefix + "_checkResults") || {};
    var result = allResults[trade];
    if (result && result.unchecked !== undefined && result.unchecked !== "") {
      var checkedParam = result.checked ? encodeURIComponent(result.checked) : "";
      var uncheckedParam = result.unchecked ? encodeURIComponent(result.unchecked) : "";
      var uncertainParam = result.uncertain ? encodeURIComponent(result.uncertain) : "";
      wx.navigateTo({
        url: "/pages/checklist/result?trade=" + trade + "&checked=" + checkedParam + "&unchecked=" + uncheckedParam + "&uncertain=" + uncertainParam,
      });
    } else {
      wx.navigateTo({
        url: "/pages/checklist/checklist?trade=" + trade,
      });
    }
  },

  onAITap: function () {
    wx.showToast({
      title: "该功能将在V3版本上线",
      icon: "none",
    });
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      path: '/pages/checklist/checklist'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      query: ''
    };
  }
});
