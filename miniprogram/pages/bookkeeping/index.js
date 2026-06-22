var stagesData = require('../../data/stages.js');

Page({
  data: {
    today: 0,
    month: 0,
    total: 0,
    records: [],
    budgetTotal: 0,
    budgetSpent: 0,
    budgetRemain: 0,
    budgetPercent: 0,
    budgetOver: false,
    hasBudget: false,
    // Stage statistics
    stageStats: [],
    expandedStage: '',
    // Migration notice
    showMigrationNotice: false,
    // Filter
    filterStage: '',
    filterCategory: '',
  },

  onLoad: function () {
    this.migrateOldRecords();
    this.loadLocalData();
  },

  onShow: function () {
    this.loadLocalData();
    this.loadCloudData();
  },

  // Migrate old records that don't have stage field
  migrateOldRecords: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var needMigrate = false;

    for (var i = 0; i < records.length; i++) {
      if (!records[i].stage) {
        records[i].stage = '其他';
        needMigrate = true;
      }
      if (!records[i].images) {
        records[i].images = [];
      }
    }

    if (needMigrate) {
      wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);
      // Show migration notice only once
      var migrated = wx.getStorageSync('bookkeeping_migrated_v2');
      if (!migrated) {
        this.setData({ showMigrationNotice: true });
        wx.setStorageSync('bookkeeping_migrated_v2', true);
      }
    }
  },

  onMigrationConfirm: function () {
    this.setData({ showMigrationNotice: false });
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
    this.setData({ records: records.slice(0, 5) });

    // Calculate stage statistics
    this.calcStageStats(records);

    // Load budget data from unified storage
    var savedBudget = wx.getStorageSync('budgetData');
    if (savedBudget && savedBudget.totalBudget > 0) {
      var totalSpent = this.data.total;
      var remain = savedBudget.totalBudget - totalSpent;
      var percent = savedBudget.totalBudget > 0 ? Math.min(100, Math.round(totalSpent / savedBudget.totalBudget * 100)) : 0;
      this.setData({
        hasBudget: true,
        budgetTotal: savedBudget.totalBudget,
        budgetSpent: totalSpent,
        budgetRemain: remain,
        budgetPercent: percent,
        budgetOver: totalSpent > savedBudget.totalBudget
      });
    } else {
      this.setData({
        hasBudget: false,
        budgetTotal: 0,
        budgetSpent: 0,
        budgetRemain: 0,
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
    wx.navigateTo({ url: "/pages/budget/set" });
  },

  // 点击记录进入详情
  onRecordTap: function (e) {
    var id = e.currentTarget.dataset.id;
    if (id) {
      wx.navigateTo({ url: "/pages/bookkeeping/detail?id=" + id });
    }
  },

  // Calculate stage statistics
  calcStageStats: function (records) {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var savedBudget = wx.getStorageSync('budgetData');
    var stageBudgets = (savedBudget && savedBudget.stageBudgets) || {};

    var statsMap = {};
    // Initialize all stages
    stages.forEach(function (s) {
      statsMap[s.name] = { total: 0, subs: {} };
      s.sub_stages.forEach(function (sub) {
        statsMap[s.name].subs[sub.name] = 0;
      });
    });
    // Add "其他" for migrated records
    if (!statsMap['其他']) {
      statsMap['其他'] = { total: 0, subs: { '其他': 0 } };
    }

    // Aggregate records
    records.forEach(function (r) {
      var stage = r.stage || '其他';
      var cat = r.category || '其他';
      var amt = Number(r.amount) || 0;
      if (!statsMap[stage]) {
        statsMap[stage] = { total: 0, subs: {} };
      }
      statsMap[stage].total += amt;
      if (!statsMap[stage].subs[cat]) {
        statsMap[stage].subs[cat] = 0;
      }
      statsMap[stage].subs[cat] += amt;
    });

    // Build stageStats array
    var stageStats = [];
    stages.forEach(function (s) {
      var stat = statsMap[s.name];
      if (!stat) return;
      var budget = stageBudgets[s.name] || {};
      var subItems = [];
      var stageBudget = 0;
      s.sub_stages.forEach(function (sub) {
        var spent = stat.subs[sub.name] || 0;
        var subBudget = budget[sub.name] || 0;
        stageBudget += subBudget;
        if (spent > 0 || subBudget > 0) {
          subItems.push({
            name: sub.name,
            spent: spent,
            budget: subBudget,
            diff: spent - subBudget
          });
        }
      });
      if (stat.total > 0 || stageBudget > 0) {
        stageStats.push({
          name: s.name,
          icon: s.icon,
          spent: stat.total,
          budget: stageBudget,
          diff: stat.total - stageBudget,
          subs: subItems
        });
      }
    });

    // Add "其他" if has data
    var otherStat = statsMap['其他'];
    if (otherStat && otherStat.total > 0) {
      var otherSubs = [];
      for (var k in otherStat.subs) {
        if (otherStat.subs[k] > 0) {
          otherSubs.push({ name: k, spent: otherStat.subs[k], budget: 0, diff: otherStat.subs[k] });
        }
      }
      stageStats.push({
        name: '其他',
        icon: '📋',
        spent: otherStat.total,
        budget: 0,
        diff: otherStat.total,
        subs: otherSubs
      });
    }

    this.setData({ stageStats: stageStats });
  },

  onStageToggle: function (e) {
    var stage = e.currentTarget.dataset.stage;
    var newExpanded = this.data.expandedStage === stage ? '' : stage;
    this.setData({ expandedStage: newExpanded });
    // When collapsing, clear filter
    if (!newExpanded) {
      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
      var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
      records = this.formatRecords(records);
      this.setData({ records: records.slice(0, 5), filterStage: '', filterCategory: '' });
    }
  },

  onSubStatTap: function (e) {
    var stage = e.currentTarget.dataset.stage;
    var category = e.currentTarget.dataset.category;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var allRecords = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    allRecords = this.formatRecords(allRecords);

    // Filter records by stage and category
    var filtered = allRecords.filter(function (r) {
      return (r.stage || '其他') === stage && (r.category || '其他') === category;
    });

    this.setData({
      records: filtered.slice(0, 20),
      filterStage: stage,
      filterCategory: category
    });
  },

  onClearFilter: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    records = this.formatRecords(records);
    this.setData({ records: records.slice(0, 5), filterStage: '', filterCategory: '' });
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
