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

  onUnload: function () {
    this._isUnloaded = true;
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
      if (self._isUnloaded) return;
      if (res.code === 0) {
        self.setData({
          totalBudget: res.total_budget,
          totalSpent: res.total_spent,
          remaining: res.total_budget - res.total_spent,
          trades: res.trades,
        });
      }
    }).catch(function () {
      if (self._isUnloaded) return;
      self.loadLocalData();
    });
  },

  loadLocalData: function () {
    var budgetData = wx.getStorageSync("budgetData");
    if (budgetData && budgetData.stageBudgets) {
      var trades = [];
      var stageBudgets = budgetData.stageBudgets || {};
      for (var stage in stageBudgets) {
        if (stageBudgets.hasOwnProperty(stage)) {
          var subs = stageBudgets[stage];
          for (var sub in subs) {
            if (subs.hasOwnProperty(sub)) {
              var budget = subs[sub];
              if (budget > 0) {
                trades.push({ trade: stage + ' - ' + sub, budget: budget, spent: 0, percentage: 0, status: "green" });
              }
            }
          }
        }
      }
      this.setData({
        totalBudget: budgetData.totalBudget || 0,
        totalSpent: 0,
        remaining: budgetData.totalBudget || 0,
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
