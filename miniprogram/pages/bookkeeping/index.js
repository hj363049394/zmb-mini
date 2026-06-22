Page({
  data: {
    today: 0,
    month: 0,
    total: 0,
    records: [],
    budgetTotal: 0,
    budgetSpent: 0,
    budgetPercent: 0,
    budgetOver: false,
    hasBudget: false,
  },

  onLoad: function () {
    this.loadLocalData();
  },

  onShow: function () {
    this.loadLocalData();
    this.loadCloudData();
  },

  loadLocalData: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var cached = wx.getStorageSync(typePrefix + "_bookkeepingSummary");
    if (cached) {
      this.setData({
        today: cached.today || 0,
        month: cached.month || 0,
        total: cached.total || 0,
      });
    }

    var records = wx.getStorageSync(typePrefix + "_bookkeepingRecords") || [];
    records = this.formatRecords(records);
    this.setData({ records: records.slice(0, 10) });

    // 加载预算数据
    var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');
    if (savedBudget && savedBudget.totalBudget > 0) {
      var totalSpent = this.data.total;
      var percent = savedBudget.totalBudget > 0 ? Math.min(100, Math.round(totalSpent / savedBudget.totalBudget * 100)) : 0;
      this.setData({
        hasBudget: true,
        budgetTotal: savedBudget.totalBudget,
        budgetSpent: totalSpent,
        budgetPercent: percent,
        budgetOver: totalSpent > savedBudget.totalBudget
      });
    } else {
      this.setData({
        hasBudget: false,
        budgetTotal: 0,
        budgetSpent: 0,
        budgetPercent: 0,
        budgetOver: false
      });
    }
  },

  loadCloudData: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

    app.callCloudFunction("bookkeeping", { type: "summary", openid }).then(function (res) {
      if (res.code === 0) {
        var data = { today: res.today, month: res.month, total: res.total };
        self.setData(data);
        wx.setStorageSync(typePrefix + "_bookkeepingSummary", data);
        getApp().pushAllToCloud();
      }
    }).catch(function () {});

    app.callCloudFunction("bookkeeping", { type: "list", openid, page: 1, page_size: 10 }).then(function (res) {
      if (res.code === 0) {
        self.setData({ records: self.formatRecords(res.list) });
      }
    }).catch(function () {});
  },

  onAddTap: function () {
    wx.navigateTo({ url: "/pages/bookkeeping/add" });
  },

  onBudgetSet: function () {
    wx.navigateTo({ url: "/pages/budget/index" });
  },

  // 点击记录进入详情
  onRecordTap: function (e) {
    var id = e.currentTarget.dataset.id;
    if (id) {
      wx.navigateTo({ url: "/pages/bookkeeping/detail?id=" + id });
    }
  },

  // 格式化记录日期显示
  formatRecords: function (records) {
    records.forEach(function (r) {
      if (r.date) {
        // ISO 格式：2026-06-19T00:00:00.000Z
        if (r.date.indexOf('T') !== -1) {
          var d = new Date(r.date);
          if (!isNaN(d.getTime())) {
            var y = d.getFullYear();
            var m = d.getMonth() + 1;
            var day = d.getDate();
            var h = d.getHours();
            var min = d.getMinutes();
            r.dateDisplay = y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
            if (h !== 0 || min !== 0) {
              r.dateDisplay += ' ' + (h < 10 ? '0' + h : h) + ':' + (min < 10 ? '0' + min : min);
            }
          } else {
            r.dateDisplay = r.date.split('T')[0];
          }
        } else if (r.date.indexOf(' ') !== -1 && r.date.indexOf(':') !== -1) {
          // 已格式化：YYYY-MM-DD HH:mm
          r.dateDisplay = r.date;
        } else {
          // 纯日期：YYYY-MM-DD
          r.dateDisplay = r.date;
        }
      }
    });
    return records;
  }
});
