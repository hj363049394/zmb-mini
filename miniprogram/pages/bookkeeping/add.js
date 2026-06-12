Page({
  data: {
    amount: "",
    categories: ["主材", "辅材", "人工", "其他"],
    selectedCategory: "主材",
    date: "",
    note: "",
  },

  onLoad: function () {
    var today = new Date();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var dateStr =
      today.getFullYear() +
      "-" +
      (month < 10 ? "0" + month : month) +
      "-" +
      (day < 10 ? "0" + day : day);

    this.setData({ date: dateStr });
  },

  onAmountInput: function (e) {
    this.setData({ amount: e.detail.value });
  },

  onCategoryTap: function (e) {
    this.setData({ selectedCategory: e.currentTarget.dataset.category });
  },

  onDateChange: function (e) {
    this.setData({ date: e.detail.value });
  },

  onNoteInput: function (e) {
    this.setData({ note: e.detail.value });
  },

  onSave: function () {
    var amount = this.data.amount;
    var selectedCategory = this.data.selectedCategory;
    var date = this.data.date;
    var note = this.data.note;

    if (!amount || Number(amount) <= 0) {
      wx.showToast({ title: "请输入金额", icon: "none" });
      return;
    }

    var app = getApp();
    var openid = app.globalData.openid;
    var self = this;

    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction("bookkeeping", {
        type: "add",
        openid: openid,
        amount: Number(amount),
        category: selectedCategory,
        trade: "",
        date: date,
        note: note,
      }).then(function (res) {
        if (res.code === 0) {
          wx.showToast({ title: "保存成功", icon: "success" });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        self.saveToLocal();
      });
    } else {
      this.saveToLocal();
    }
  },

  saveToLocal: function () {
    var records = wx.getStorageSync("bookkeepingRecords") || [];
    records.unshift({
      amount: Number(this.data.amount),
      category: this.data.selectedCategory,
      trade: "",
      date: this.data.date,
      note: this.data.note,
      created_at: new Date().toISOString(),
    });
    wx.setStorageSync("bookkeepingRecords", records);
    wx.showToast({ title: "保存成功", icon: "success" });
    setTimeout(function () { wx.navigateBack(); }, 1500);
  },
});
