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
        if (r.date.indexOf(':') !== -1) {
          r.dateDisplay = r.date;
        } else if (r.created_at) {
          var d = new Date(typeof r.created_at === 'string' ? r.created_at.replace(/Z/g, '') : r.created_at);
          if (!isNaN(d.getTime())) {
            var h = d.getHours();
            var min = d.getMinutes();
            r.dateDisplay = r.date + ' ' + (h < 10 ? '0' + h : h) + ':' + (min < 10 ? '0' + min : min);
          } else {
            r.dateDisplay = r.date;
          }
        } else {
          r.dateDisplay = r.date;
        }
      }
    });
    return records;
  }
});
