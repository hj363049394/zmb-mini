Page({
  data: {
    totalBudget: "",
    tradeList: ["水电", "防水", "瓦工", "木工", "油漆", "安装", "设计", "拆改", "软装", "其他"],
    tradeBudgets: {},
    totalTradeBudget: 0,
  },

  onLoad: function () {
    var tradeBudgets = {};
    for (var i = 0; i < this.data.tradeList.length; i++) {
      tradeBudgets[this.data.tradeList[i]] = "";
    }
    this.setData({ tradeBudgets: tradeBudgets });
  },

  onTotalBudgetInput: function (e) {
    this.setData({ totalBudget: e.detail.value });
  },

  onTradeBudgetInput: function (e) {
    var trade = e.currentTarget.dataset.trade;
    var tradeBudgets = this.data.tradeBudgets;
    tradeBudgets[trade] = e.detail.value;
    this.calcTotal();
  },

  calcTotal: function () {
    var totalTradeBudget = 0;
    for (var key in this.data.tradeBudgets) {
      if (this.data.tradeBudgets.hasOwnProperty(key)) {
        var val = this.data.tradeBudgets[key];
        if (val && Number(val) > 0) {
          totalTradeBudget += Number(val);
        }
      }
    }
    this.setData({ totalTradeBudget: totalTradeBudget });
  },

  onSmartAllocate: function () {
    wx.showToast({ title: "该功能将在V2版本上线", icon: "none" });
  },

  onSave: function () {
    var totalBudget = this.data.totalBudget;
    var tradeBudgets = this.data.tradeBudgets;
    if (!totalBudget || Number(totalBudget) <= 0) {
      wx.showToast({ title: "请输入总预算", icon: "none" });
      return;
    }

    var tradeBudgetsNum = {};
    for (var trade in tradeBudgets) {
      if (tradeBudgets.hasOwnProperty(trade)) {
        var val = tradeBudgets[trade];
        if (val && Number(val) > 0) {
          tradeBudgetsNum[trade] = Number(val);
        }
      }
    }

    var app = getApp();
    var openid = app.globalData.openid;
    var localData = { trade_budgets: tradeBudgetsNum, total_budget: Number(totalBudget) };
    var self = this;

    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction("budget", {
        type: "set",
        openid: openid,
        trade_budgets: tradeBudgetsNum,
        total_budget: Number(totalBudget),
      }).then(function (res) {
        if (res.code === 0) {
          wx.setStorageSync("budgetData", localData);
          wx.showToast({ title: "保存成功", icon: "success" });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        wx.setStorageSync("budgetData", localData);
        wx.showToast({ title: "已保存到本地", icon: "none" });
        setTimeout(function () { wx.navigateBack(); }, 1500);
      });
    } else {
      wx.setStorageSync("budgetData", localData);
      wx.showToast({ title: "保存成功", icon: "success" });
      setTimeout(function () { wx.navigateBack(); }, 1500);
    }
  },
});
