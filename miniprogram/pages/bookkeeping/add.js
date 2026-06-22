Page({
  data: {
    amount: "",
    categories: ["主材", "辅材", "人工", "其他"],
    partialCategories: ["主材", "辅材", "人工", "成品保护", "局部拆除", "其他"],
    luxuryCategories: ["家具", "软装", "家电", "智能家居", "人工", "其他"],
    selectedCategory: "主材",
    date: "",
    note: "",
    isEdit: false,
    editRecordId: null,
    editCreatedAt: null,
  },

  onLoad: function (options) {
    var today = new Date();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var dateStr =
      today.getFullYear() +
      "-" +
      (month < 10 ? "0" + month : month) +
      "-" +
      (day < 10 ? "0" + day : day);

    // 根据装修类型动态设置分类
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var categories = this.data.categories;
    var defaultCategory = '主材';
    if (decorationType === 'partial') {
      categories = this.data.partialCategories;
    } else if (decorationType === 'luxury') {
      categories = this.data.luxuryCategories;
      defaultCategory = '家具';
    }

    this.setData({ date: dateStr, categories: categories, selectedCategory: defaultCategory });

    // 编辑模式：回填数据
    if (options.edit === '1' && options.record) {
      try {
        var record = JSON.parse(decodeURIComponent(options.record));
        this.setData({
          isEdit: true,
          editRecordId: record._id || null,
          editCreatedAt: record.created_at || null,
          amount: String(record.amount || ''),
          selectedCategory: record.category || defaultCategory,
          date: record.date || dateStr,
          note: record.note || ''
        });
      } catch (e) {
        console.error('解析编辑记录失败:', e);
      }
    }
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

    if (this.data.isEdit) {
      // 编辑模式：更新本地记录
      this.updateLocalRecord();
      return;
    }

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

  // 更新本地记录（编辑模式）
  updateLocalRecord: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + "_bookkeepingRecords") || [];
    var editId = this.data.editRecordId;
    var editCreatedAt = this.data.editCreatedAt;

    var found = false;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if ((editId && r._id === editId) || (editCreatedAt && r.created_at === editCreatedAt)) {
        records[i].amount = Number(this.data.amount);
        records[i].category = this.data.selectedCategory;
        records[i].date = this.data.date;
        records[i].note = this.data.note;
        found = true;
        break;
      }
    }

    if (!found) {
      wx.showToast({ title: '记录不存在', icon: 'none' });
      return;
    }

    wx.setStorageSync(typePrefix + "_bookkeepingRecords", records);

    // 重新计算汇总
    var today = new Date();
    var todayStr = today.getFullYear() + '-' +
      ('0' + (today.getMonth() + 1)).slice(-2) + '-' +
      ('0' + today.getDate()).slice(-2);
    var monthPrefix = todayStr.substring(0, 7);

    var totalAmount = 0;
    var todayAmount = 0;
    var monthAmount = 0;
    records.forEach(function (r) {
      var amt = Number(r.amount) || 0;
      totalAmount += amt;
      if (r.date === todayStr) todayAmount += amt;
      if (r.date && r.date.substring(0, 7) === monthPrefix) monthAmount += amt;
    });

    var summaryData = { today: todayAmount, month: monthAmount, total: totalAmount };
    wx.setStorageSync(typePrefix + "_bookkeepingSummary", summaryData);

    // 同步到云端
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction("bookkeeping", {
        type: "update",
        openid: openid,
        recordId: editId || '',
        recordCreatedAt: editCreatedAt || '',
        amount: Number(this.data.amount),
        category: this.data.selectedCategory,
        date: this.data.date,
        note: this.data.note
      }).catch(function () {});
    }

    wx.showToast({ title: "修改成功", icon: "success" });
    setTimeout(function () { wx.navigateBack(); }, 1500);
  },

  saveToLocal: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + "_bookkeepingRecords") || [];
    records.unshift({
      amount: Number(this.data.amount),
      category: this.data.selectedCategory,
      trade: "",
      date: this.data.date,
      note: this.data.note,
      created_at: new Date().toISOString(),
    });
    wx.setStorageSync(typePrefix + "_bookkeepingRecords", records);
    getApp().pushAllToCloud();
    wx.showToast({ title: "保存成功", icon: "success" });
    setTimeout(function () { wx.navigateBack(); }, 1500);
  },
});
