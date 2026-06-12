Page({
  data: {
    totalBudget: 0,
    totalSpent: 0,
    remaining: 0,
    trades: [],
  },

  onLoad: function () {
    this.loadData();
  },

  onShow: function () {
    this.loadData();
  },

  loadData: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    var self = this;

    if (!openid || app.globalData.cloudAvailable === false) {
      this.loadLocalData();
      return;
    }

    app.callCloudFunction("budget", { type: "getComparison", openid: openid }).then(function (res) {
      if (res.code === 0) {
        self.setData({
          totalBudget: res.total_budget,
          totalSpent: res.total_spent,
          remaining: res.total_budget - res.total_spent,
          trades: res.trades,
        });
      }
    }).catch(function () {
      self.loadLocalData();
    });
  },

  loadLocalData: function () {
    var budgetData = wx.getStorageSync("budgetData");
    if (budgetData) {
      var trades = [];
      var tradeBudgets = budgetData.trade_budgets || {};
      for (var trade in tradeBudgets) {
        if (tradeBudgets.hasOwnProperty(trade)) {
          var budget = tradeBudgets[trade];
          trades.push({ trade: trade, budget: budget, spent: 0, percentage: 0, status: "green" });
        }
      }
      this.setData({
        totalBudget: budgetData.total_budget || 0,
        totalSpent: 0,
        remaining: budgetData.total_budget || 0,
        trades: trades,
      });
    }
  },

  onAdjustBudget: function () {
    wx.navigateTo({ url: "/pages/budget/set" });
  },

  onSetBudget: function () {
    wx.navigateTo({ url: "/pages/budget/set" });
  },
});
