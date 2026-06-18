Page({
  data: {
    today: 0,
    month: 0,
    total: 0,
    records: [],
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
    this.setData({ records: records.slice(0, 10) });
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
      }
    }).catch(function () {});

    app.callCloudFunction("bookkeeping", { type: "list", openid, page: 1, page_size: 10 }).then(function (res) {
      if (res.code === 0) {
        self.setData({ records: res.list });
      }
    }).catch(function () {});
  },

  onAddTap: function () {
    wx.navigateTo({ url: "/pages/bookkeeping/add" });
  },
});
