var checklistData = require('../../data/checklist.js');

Page({
  data: {
    checkMode: 'quick',
    filterPriority: 'all',
    currentTrade: '水电',
    trades: ['水电', '防水', '瓦工', '木工', '油漆', '安装'],
    tradeIcons: {
      '水电': '💡',
      '防水': '🚿',
      '瓦工': '🧱',
      '木工': '🪚',
      '油漆': '🎨',
      '安装': '🔧'
    },
    items: [],
    coreItems: [],
    filteredItems: [],
    groupedCoreItems: [],
    groupedFilteredItems: [],
    results: {},
    problemPhotos: {},
    problemRemarks: {},
    expandedId: '',
    summary: { passed: 0, problem: 0, uncertain: 0, unchecked: 0, checked: 0 },
    totalItems: 0,
    // 前期准备阶段引导页
    isPrepStage: false,
    coreSummary: [
      { trade: '水电', count: 7 },
      { trade: '防水', count: 5 },
      { trade: '瓦工', count: 6 },
      { trade: '木工', count: 5 },
      { trade: '油漆', count: 5 },
      { trade: '安装', count: 4 }
    ]
  },

  onLoad: function(options) {
    // 检查是否为前期准备阶段
    var currentStageIndex = wx.getStorageSync('currentStageIndex') || 0;
    var isPrepStage = currentStageIndex === 0;

    if (isPrepStage) {
      this.setData({ isPrepStage: true });
      return;
    }

    var trade = options.trade || '水电';
    this.setData({ currentTrade: trade, isPrepStage: false });
    this.loadChecklist();
    this.restoreResults();
  },

  onShow: function() {
    // 每次显示时检查阶段状态（用户可能从详情页标记完成了前期准备）
    var currentStageIndex = wx.getStorageSync('currentStageIndex') || 0;
    var isPrepStage = currentStageIndex === 0;
    if (isPrepStage !== this.data.isPrepStage) {
      this.setData({ isPrepStage: isPrepStage });
      if (!isPrepStage) {
        this.loadChecklist();
        this.restoreResults();
      }
    }
  },

  onUnload: function() {
    if (!this.data.isPrepStage) {
      this.saveResults();
    }
  },

  // 前期准备阶段：预览验收内容
  previewChecklist: function() {
    this.setData({ isPrepStage: false });
    this.loadChecklist();
  },

  loadChecklist: function() {
    var trade = this.data.currentTrade;
    var data = checklistData[trade];
    if (!data) return;

    var problemPhotos = this.data.problemPhotos;
    var items = data.items.map(function(item) {
      var photos = problemPhotos[item.id] || [];
      return Object.assign({}, item, {
        photos: photos,
        canAddPhoto: photos.length < 3
      });
    });
    var coreItems = items.filter(function(item) {
      return item.priority === 'core';
    });

    this.setData({ items: items, coreItems: coreItems });
    this.filterItems();
    this.calcSummary();
  },

  restoreResults: function() {
    var trade = this.data.currentTrade;
    var saved = wx.getStorageSync('checklist_results_' + trade);
    if (saved) {
      try {
        var parsed = JSON.parse(saved);
      this.setData({ results: parsed.results || {}, problemPhotos: parsed.problemPhotos || {}, problemRemarks: parsed.problemRemarks || {} });
      } catch (e) {
        // ignore parse errors
      }
    }
  },

  saveResults: function() {
    var trade = this.data.currentTrade;
    var data = JSON.stringify({
      results: this.data.results,
      problemPhotos: this.data.problemPhotos,
      problemRemarks: this.data.problemRemarks
    });
    wx.setStorageSync('checklist_results_' + trade, data);
  },

  switchMode: function(e) {
    var mode = e.currentTarget.dataset.mode;
    this.setData({ checkMode: mode });
    this.filterItems();
    this.calcSummary();
  },

  switchTrade: function(e) {
    var trade = e.currentTarget.dataset.trade;
    if (trade === this.data.currentTrade) return;

    this.saveResults();

    this.setData({
      currentTrade: trade,
      results: {},
      problemPhotos: {},
      problemRemarks: {},
      expandedId: '',
      filterPriority: 'all'
    });
    this.loadChecklist();
    this.restoreResults();
    this.calcSummary();
  },

  filterItems: function() {
    var items;
    if (this.data.checkMode === 'quick') {
      items = this.data.coreItems;
      var groupedCore = this.groupByTrade(items);
      this.setData({ filteredItems: items, groupedCoreItems: groupedCore });
    } else {
      items = this.data.items;
      if (this.data.filterPriority !== 'all') {
        var fp = this.data.filterPriority;
        items = items.filter(function(item) {
          return item.priority === fp;
        });
      }
      var groupedFiltered = this.groupByTrade(items);
      this.setData({ filteredItems: items, groupedFilteredItems: groupedFiltered });
    }
  },

  groupByTrade: function(items) {
    var trade = this.data.currentTrade;
    return [{ trade: trade, items: items }];
  },

  setFilter: function(e) {
    var priority = e.currentTarget.dataset.priority;
    this.setData({ filterPriority: priority });
    this.filterItems();
  },

  checkItem: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    var results = this.data.results;

    if (results[id] === status) {
      delete results[id];
    } else {
      results[id] = status;
    }

    this.setData({ results: results });
    this.calcSummary();
    this.saveResults();
  },

  calcSummary: function() {
    var items = this.data.checkMode === 'quick' ? this.data.coreItems : this.data.items;
    var results = this.data.results;
    var passed = 0, problem = 0, uncertain = 0, unchecked = 0;

    for (var i = 0; i < items.length; i++) {
      var s = results[items[i].id];
      if (s === 'passed') passed++;
      else if (s === 'problem') problem++;
      else if (s === 'uncertain') uncertain++;
      else unchecked++;
    }

    this.setData({
      summary: {
        passed: passed,
        problem: problem,
        uncertain: uncertain,
        unchecked: unchecked,
        checked: passed + problem + uncertain
      },
      totalItems: items.length
    });
  },

  quickPassAll: function() {
    var that = this;
    var count = that.data.coreItems.length;
    wx.showModal({
      title: '确认验收',
      content: '确认' + count + '项核心检查项全部通过？',
      confirmColor: '#00B894',
      success: function(res) {
        if (res.confirm) {
          var results = {};
          for (var i = 0; i < that.data.coreItems.length; i++) {
            results[that.data.coreItems[i].id] = 'passed';
          }
          that.setData({ results: results });
          that.calcSummary();
          that.saveResults();
          that.saveResult('quick');
        }
      }
    });
  },

  switchToDetailed: function() {
    this.setData({ checkMode: 'detailed' });
    this.filterItems();
    this.calcSummary();
  },

  saveResult: function(mode) {
    var that = this;
    var data = {
      trade: this.data.currentTrade,
      check_mode: mode || this.data.checkMode,
      results: this.data.results,
      summary: this.data.summary,
      problemPhotos: this.data.problemPhotos,
      problemRemarks: this.data.problemRemarks
    };
    console.log('saveResult', data);

    // 同步到云端
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      var results = this.data.results;
      var checkedIds = [];
      var uncheckedIds = [];
      var uncertainIds = [];
      var items = this.data.items;
      for (var i = 0; i < items.length; i++) {
        var id = items[i].id;
        var status = results[id];
        if (status === 'passed') checkedIds.push(id);
        else if (status === 'problem') uncheckedIds.push(id);
        else if (status === 'uncertain') uncertainIds.push(id);
      }
      app.callCloudFunction('checklist', {
        type: 'saveResult',
        trade: this.data.currentTrade,
        checked_ids: checkedIds,
        unchecked_ids: uncheckedIds,
        uncertain_ids: uncertainIds
      }).then(function(res) {
        console.log('验收结果已同步到云端', res);
      }).catch(function(err) {
        console.log('验收结果同步失败', err);
      });
    }

    this.saveResults();

    // 推进进度：验收完成后更新当前子阶段
    this.advanceProgress(this.data.currentTrade);

    var summary = this.data.summary;
    var hasProblem = summary.problem > 0;
    var msg = hasProblem
      ? '验收完成：' + summary.passed + '项通过，' + summary.problem + '项有问题'
      : '验收完成：' + summary.passed + '项全部通过';

    wx.showModal({
      title: '验收结果已保存',
      content: msg,
      showCancel: false,
      confirmText: '返回进度',
      confirmColor: '#FF6B35',
      success: function() {
        wx.switchTab({ url: '/pages/progress/index' });
      }
    });
  },

  // 验收完成后推进进度到下一个子阶段
  advanceProgress: function(trade) {
    var stagesData = require('../../data/stages.js');
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    // 工种名到子阶段ID的映射
    var tradeToSubId = {
      '水电': 'sub_sd', '防水': 'sub_fs', '瓦工': 'sub_wg',
      '木工': 'sub_mg', '油漆': 'sub_yq', '安装': 'sub_az'
    };
    var currentSubId = tradeToSubId[trade];
    if (!currentSubId) return;

    // 找到当前子阶段在整体进度中的位置
    var currentStageIndex = wx.getStorageSync('currentStageIndex') || 0;
    var currentSubIndex = wx.getStorageSync('currentSubIndex') || 0;

    // 遍历所有阶段，找到当前验收工种对应的位置
    var foundStageIdx = -1;
    var foundSubIdx = -1;
    for (var si = 0; si < stages.length; si++) {
      for (var subi = 0; subi < stages[si].sub_stages.length; subi++) {
        if (stages[si].sub_stages[subi].id === currentSubId) {
          foundStageIdx = si;
          foundSubIdx = subi;
          break;
        }
      }
      if (foundStageIdx >= 0) break;
    }

    if (foundStageIdx < 0) return;

    // 只有当验收的工种是当前进度所在的子阶段时，才推进
    if (foundStageIdx === currentStageIndex && foundSubIdx === currentSubIndex) {
      // 记录已完成的子阶段
      var completedSubs = wx.getStorageSync('completedSubs') || [];
      if (completedSubs.indexOf(currentSubId) === -1) {
        completedSubs.push(currentSubId);
        wx.setStorageSync('completedSubs', completedSubs);
      }

      // 推进到下一个子阶段
      var nextStageIdx = currentStageIndex;
      var nextSubIdx = currentSubIndex + 1;
      if (nextSubIdx >= stages[currentStageIndex].sub_stages.length) {
        nextStageIdx = currentStageIndex + 1;
        nextSubIdx = 0;
      }
      if (nextStageIdx < stages.length) {
        wx.setStorageSync('currentStageIndex', nextStageIdx);
        wx.setStorageSync('currentSubIndex', nextSubIdx);
      }

      // 同步到云端
      var app = getApp();
      app.syncProgressToCloud();
    }
  },

  onBack: function() {
    this.saveResults();
    wx.switchTab({ url: '/pages/progress/index' });
  },

  addPhoto: function(e) {
    var that = this;
    var id = e.currentTarget.dataset.id;
    wx.chooseImage({
      count: 3 - (that.data.problemPhotos[id] || []).length,
      sizeType: ['compressed'],
      sourceType: ['camera', 'album'],
      success: function(res) {
        var photos = that.data.problemPhotos[id] || [];
        var newPhotos = photos.concat(res.tempFilePaths);
        var problemPhotos = that.data.problemPhotos;
        problemPhotos[id] = newPhotos;
        that.setData({ problemPhotos: problemPhotos });
        that.updateItemPhotos(id, newPhotos);
        that.saveResults();
      }
    });
  },

  deletePhoto: function(e) {
    var id = e.currentTarget.dataset.id;
    var src = e.currentTarget.dataset.src;
    var photos = this.data.problemPhotos[id] || [];
    var newPhotos = photos.filter(function(p) { return p !== src; });
    var problemPhotos = this.data.problemPhotos;
    problemPhotos[id] = newPhotos;
    this.setData({ problemPhotos: problemPhotos });
    this.updateItemPhotos(id, newPhotos);
    this.saveResults();
  },

  updateItemPhotos: function(id, photos) {
    var items = this.data.items.map(function(item) {
      if (item.id === id) {
        return Object.assign({}, item, { photos: photos, canAddPhoto: photos.length < 3 });
      }
      return item;
    });
    var coreItems = this.data.coreItems.map(function(item) {
      if (item.id === id) {
        return Object.assign({}, item, { photos: photos, canAddPhoto: photos.length < 3 });
      }
      return item;
    });
    this.setData({ items: items, coreItems: coreItems });
    this.filterItems();
  },

  previewPhoto: function(e) {
    var src = e.currentTarget.dataset.src;
    wx.previewImage({
      current: src,
      urls: [src]
    });
  },

  inputRemark: function(e) {
    var id = e.currentTarget.dataset.id;
    var value = e.detail.value;
    var problemRemarks = this.data.problemRemarks;
    problemRemarks[id] = value;
    this.setData({ problemRemarks: problemRemarks });
    this.saveResults();
  }
});
