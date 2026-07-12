var stagesData = require('../../data/stages.js');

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
        // V1.14：截断到小数点后2位，避免浮点数精度问题
        var remaining = Math.round((res.total_budget - res.total_spent) * 100) / 100;
        self.setData({
          totalBudget: res.total_budget,
          totalSpent: res.total_spent,
          remaining: remaining,
          trades: res.trades,
        });
      }
    }).catch(function () {
      if (self._isUnloaded) return;
      self.loadLocalData();
    });
  },

  loadLocalData: function () {
    // 按装修类型分键读取预算数据，与 collectAllLocalData 同步链路保持一致
    var budgetData = wx.getStorageSync((wx.getStorageSync('decoration_type') || 'rough') + "_budgetData");
    if (!budgetData || !budgetData.stageBudgets) return;

    var trades = [];
    var stageBudgets = budgetData.stageBudgets || {};
    var stageDisplay = budgetData.stageDisplay || null;

    for (var stageKey in stageBudgets) {
      if (!stageBudgets.hasOwnProperty(stageKey)) continue;
      var subs = stageBudgets[stageKey];

      // 解析阶段展示名：优先用 stageDisplay，fallback 用 resolveNameById，最后用 key 本身
      var stageDisplayInfo = stageDisplay && stageDisplay[stageKey];
      var stageName = '';
      if (stageDisplayInfo && stageDisplayInfo.name) {
        stageName = stageDisplayInfo.name;
      } else {
        // key 可能是 stage_id（新格式）或 stage_name（旧格式）
        var resolved = stagesData.resolveNameById(stageKey);
        stageName = resolved || stageKey;
      }

      for (var subKey in subs) {
        if (!subs.hasOwnProperty(subKey)) continue;
        var budget = subs[subKey];
        if (budget > 0) {
          // 解析子阶段展示名：优先用 stageDisplay.subs，fallback 用 resolveNameById，最后用 key 本身
          var subName = '';
          if (stageDisplayInfo && stageDisplayInfo.subs && stageDisplayInfo.subs[subKey]) {
            subName = stageDisplayInfo.subs[subKey];
          } else {
            var resolvedSub = stagesData.resolveNameById(subKey);
            subName = resolvedSub || subKey;
          }
          trades.push({
            trade: stageName + ' - ' + subName,
            budget: budget,
            spent: 0,
            percentage: 0,
            status: "green"
          });
        }
      }
    }

    this.setData({
      totalBudget: budgetData.totalBudget || 0,
      totalSpent: 0,
      remaining: budgetData.totalBudget || 0,
      trades: trades,
    });
  },

  onAdjustBudget: function () {
    wx.navigateTo({ url: "/pages/budget/set" });
  },

  onSetBudget: function () {
    wx.navigateTo({ url: "/pages/budget/set" });
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修预算，一起装个家',
      path: '/pages/bookkeeping/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修预算，一起装个家',
      query: ''
    };
  }
});
