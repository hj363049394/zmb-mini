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
        self.setData({ records: res.list });
      }
    }).catch(function () {});
  },

  onAddTap: function () {
    wx.navigateTo({ url: "/pages/bookkeeping/add" });
  },

  onBudgetSet: function () {
    wx.navigateTo({ url: "/pages/budget/index" });
  },

  // 长按记账记录弹出操作菜单
  onRecordLongPress: function (e) {
    var index = e.currentTarget.dataset.index;
    var record = this.data.records[index];
    if (!record) return;

    var self = this;
    wx.showActionSheet({
      itemList: ['编辑', '删除'],
      success: function (res) {
        if (res.tapIndex === 0) {
          // 编辑
          self.editRecord(index, record);
        } else if (res.tapIndex === 1) {
          // 删除
          self.deleteRecord(index, record);
        }
      }
    });
  },

  // 编辑记账记录
  editRecord: function (index, record) {
    var recordStr = JSON.stringify(record);
    wx.navigateTo({
      url: '/pages/bookkeeping/add?edit=1&record=' + encodeURIComponent(recordStr)
    });
  },

  // 删除记账记录
  deleteRecord: function (index, record) {
    var self = this;
    wx.showModal({
      title: '确认删除',
      content: '删除后不可恢复，确认删除这条记账记录？',
      confirmColor: '#EF4444',
      success: function (res) {
        if (!res.confirm) return;

        var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
        var records = wx.getStorageSync(typePrefix + "_bookkeepingRecords") || [];

        // 从本地删除
        var targetId = record._id || record.created_at;
        records = records.filter(function (r) {
          return (r._id || r.created_at) !== targetId;
        });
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

        // 更新页面数据
        self.setData({
          records: records.slice(0, 10),
          today: todayAmount,
          month: monthAmount,
          total: totalAmount
        });

        // 更新预算进度
        var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');
        if (savedBudget && savedBudget.totalBudget > 0) {
          var percent = Math.min(100, Math.round(totalAmount / savedBudget.totalBudget * 100));
          self.setData({
            budgetSpent: totalAmount,
            budgetPercent: percent,
            budgetOver: totalAmount > savedBudget.totalBudget
          });
        }

        // 同步到云端
        var app = getApp();
        var openid = app.globalData.openid;
        if (openid && app.globalData.cloudAvailable !== false) {
          app.callCloudFunction("bookkeeping", {
            type: "delete",
            openid: openid,
            recordId: record._id || '',
            recordCreatedAt: record.created_at || ''
          }).catch(function () {});
        }

        wx.showToast({ title: '已删除', icon: 'success' });
      }
    });
  },
});
