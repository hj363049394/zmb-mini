var checklistData = require('../../data/checklist.js');
var tradeStageMap = require('../../data/tradeStageMap');
var phoneAuth = require('../../utils/phone-auth.js');

Page({
  data: {
    checkMode: 'quick',
    filterPriority: 'all',
    currentTrade: '水电',
    trades: [],
    // 每个tab的状态: 'current' | 'available' | 'completed' | 'locked'
    tradeStates: {},
    tradeIcons: {}, // 从 tradeStageMap 动态生成
    items: [],
    coreItems: [],
    filteredItems: [],
    groupedCoreItems: [],
    groupedFilteredItems: [],
    results: {},
    problemPhotos: {},
    problemRemarks: {},
    expandedId: '',
    _lastDecorationType: '', // 用于检测装修类型变化
    summary: { passed: 0, problem: 0, uncertain: 0, unchecked: 0, checked: 0 },
    totalItems: 0,
    isPrepStage: false,
    coreSummary: [], // 从 tradeStageMap 动态生成
    // 关联吐槽
    relatedTucaos: [],
    relatedTucaoCount: 0,
    tucaoLoaded: false,
    // 自定义验收项弹窗
    showCustomPopup: false,
    customPopupPriority: 'core',
    customPopupName: '',
    customPopupCanConfirm: false
  },

  onLoad: function(options) {
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var isPrepStage = this._isPrepStageFromStatus(subStageStatus);

    // 动态生成 coreSummary（用于前期准备阶段预览）
    var coreSummary = this._buildCoreSummary(decorationType);

    if (isPrepStage) {
      this.setData({ isPrepStage: true, _lastDecorationType: decorationType, coreSummary: coreSummary });
      return;
    }

    // 从进度页跳转时，通过 globalData 中转当前工种
    var app = getApp();
    var targetTrade = app.globalData.targetChecklistTrade || options.trade || null;

    this.initTradesAndStates(targetTrade);
    this.setData({ isPrepStage: false, coreSummary: coreSummary });
    this.loadChecklist();
    this.restoreResults();

    // 清除中转参数
    if (app.globalData.targetChecklistTrade) {
      app.globalData.targetChecklistTrade = null;
    }
  },

  // 动态生成 coreSummary（从 tradeStageMap 读取，移除硬编码）
  _buildCoreSummary: function(decorationType) {
    var result = [];
    var availableTrades = tradeStageMap.getAvailableTrades(decorationType);
    for (var i = 0; i < availableTrades.length; i++) {
      var trade = availableTrades[i];
      var info = tradeStageMap.getTradeInfo(trade);
      if (info && info.hasChecklist) {
        result.push({ trade: trade, count: info.itemCount || 0 });
      }
    }
    return result;
  },

  // 获取工种图标（从 tradeStageMap 读取，移除硬编码 tradeIcons）
  _getTradeIcon: function(trade) {
    return tradeStageMap.getTradeIcon(trade);
  },

  onShow: function() {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    // 每次显示时重新计算tab状态（进度可能已变化）
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var isPrepStage = this._isPrepStageFromStatus(subStageStatus);
    var typeChanged = (decorationType !== this.data._lastDecorationType);

    if (isPrepStage !== this.data.isPrepStage) {
      this.setData({ isPrepStage: isPrepStage, _lastDecorationType: decorationType });
      if (!isPrepStage) {
        this.initTradesAndStates(this.data.currentTrade);
        this.loadChecklist();
        this.restoreResults();
      }
      return;
    }

    // 装修类型变化时，无论是否前期准备阶段，都需要更新
    if (typeChanged) {
      this.saveResults();
      this.setData({
        _lastDecorationType: decorationType,
        results: {},
        problemPhotos: {},
        problemRemarks: {}
      });
      if (!isPrepStage) {
        this.initTradesAndStates(null);
        this.loadChecklist();
        this.restoreResults();
        this.calcSummary();
        this.loadRelatedTucao();
      }
      return;
    }

    // 非前期准备阶段，检查是否需要切换工种
    if (!isPrepStage) {
      var app = getApp();
      var targetTrade = app.globalData.targetChecklistTrade || null;
      if (targetTrade) {
        // 从进度页跳转，切换到目标工种
        app.globalData.targetChecklistTrade = null;
        this.initTradesAndStates(targetTrade);
        this.loadChecklist();
        this.restoreResults();
      } else {
        // 普通返回，刷新tab状态并自动定位到当前进度对应的工种
        this.refreshTabStatesAndTrade();
      }
      // 加载关联吐槽
      this.loadRelatedTucao();
    }

    // 修复清除缓存后验收页显示异常问题：
    // 若本地 subStageStatus 为空，主动从 user_data 集合拉取云端数据
    this.ensureCloudDataLoaded();
  },

  // 主动从云端 user_data 集合拉取数据，用于清除缓存后恢复验收页状态
  // P1-B 修复：本地有数据时也需定期拉取云端最新（超过 30 分钟强制刷新）
  ensureCloudDataLoaded: function() {
    var that = this;
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;

    // P1-B: 本地有数据时检查上次同步时间，超过 30 分钟强制拉取
    if (localHasNewModel) {
      var lastSync = wx.getStorageSync('_last_cloud_sync') || 0;
      var elapsed = Date.now() - lastSync;
      if (elapsed < 30 * 60 * 1000) return; // 30 分钟内已同步，跳过
      console.log('[checklist.ensureCloudDataLoaded] 距上次同步超 30 分钟，强制拉取云端最新');
    }

    var app = getApp();
    var openid = app.globalData.openid;

    // login 尚未完成：注册一次性回调
    if (!openid) {
      console.log('[checklist.ensureCloudDataLoaded] 等待 login 完成后再拉取');
      app.addLoginCallback(function() {
        if (that._isUnloaded) return;
        setTimeout(function() {
          if (that._isUnloaded) return;
          that.doPullCloudData();
        }, 800);
      });
      return;
    }
    if (openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;

    that.doPullCloudData();
  },

  // 实际执行云端数据拉取
  doPullCloudData: function() {
    var that = this;
    var app = getApp();
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;
    if (localHasNewModel) {
      // 本地已有数据，重新计算 isPrepStage
      var isPrepStage = that._isPrepStageFromStatus(localStatus);
      if (isPrepStage !== that.data.isPrepStage) {
        that.setData({ isPrepStage: isPrepStage, _lastDecorationType: decorationType });
        if (!isPrepStage) {
          that.initTradesAndStates(that.data.currentTrade);
          that.loadChecklist();
          that.restoreResults();
        }
      }
      return;
    }

    console.log('[checklist.doPullCloudData] 本地无数据，主动从云端拉取');
    // 方案R：验收页只需要 progress 的 globalData（decoration_type），只调 pullProgress（避免 pullAll 聚合超限）
    // checklist 字段已剥离到独立集合，由下方 listAllChecklistResults 拉取
    app.callCloudFunction('sync', { action: 'pullProgress' }).then(function(res) {
      if (that._isUnloaded) return;
      if (res && res.code === 0 && res.data) {
        var cloudDoc = {
          globalData: res.data.globalData || {},
          typeData: res.data.typeData || {},
          globalBusinessData: {}
        };
        app.applyCloudDataToLocal(cloudDoc);
      }
      // 拉取独立集合的 checklist 数据（同时触发方案M迁移）
      return app.callCloudFunction('checklist', {
        type: 'listAllChecklistResults',
        openid: app.globalData.openid
      });
    }).then(function(res2) {
      if (that._isUnloaded) return;
      if (res2 && res2.code === 0 && res2.data && res2.data.length > 0) {
        // 写回本地缓存
        var decorationType2 = wx.getStorageSync('decoration_type') || 'rough';
        for (var i = 0; i < res2.data.length; i++) {
          var item = res2.data[i];
          wx.setStorageSync(decorationType2 + '_checklist_results_' + item.trade, JSON.stringify({
            results: item.results || {},
            problemPhotos: item.problemPhotos || {},
            problemRemarks: item.problemRemarks || {}
          }));
        }
      }
      // 重新计算 isPrepStage 并刷新页面
      var newStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
      var isPrepStage = that._isPrepStageFromStatus(newStatus);
      that.setData({ isPrepStage: isPrepStage, _lastDecorationType: decorationType });
      if (!isPrepStage) {
        that.initTradesAndStates(that.data.currentTrade);
        that.loadChecklist();
        that.restoreResults();
      }
      console.log('[checklist.doPullCloudData] 云端数据已加载，重新渲染');
    }).catch(function(err) {
      console.log('[checklist.doPullCloudData] 拉取失败', err);
    });
  },

  onUnload: function() {
    this._isUnloaded = true;
    if (!this.data.isPrepStage) {
      this.saveResults();
    }
  },

  /**
   * 初始化trades列表和各tab状态
   * @param {string|null} targetTrade - 目标工种（从进度页传入），优先定位到此tab
   */
  initTradesAndStates: function(targetTrade) {
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';

    // 从映射表获取有验收数据的工种列表（按阶段顺序排列）
    var availableTrades = tradeStageMap.getAvailableTrades(decorationType);

    // 计算每个tab的状态（新模型：基于subStageStatus）
    var prefix = decorationType + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var tradeStates = tradeStageMap.getTradeStatesByStatus(subStageStatus, decorationType);

    // 过滤出实际显示的trades（包含 hasChecklist:false 的工种，用户可添加自定义验收项）
    var displayTrades = [];
    var tradeIcons = {};
    for (var i = 0; i < availableTrades.length; i++) {
      var t = availableTrades[i];
      var state = tradeStates[t];
      // 显示所有非 hidden 的tab（包括locked和completed）
      if (state && state !== 'hidden') {
        displayTrades.push(t);
        tradeIcons[t] = tradeStageMap.getTradeIcon(t);
      }
    }

    // 确定当前选中的trade：
    // 1. 有目标工种且该工种可操作 → 用目标工种
    // 2. 否则 → 找到状态为 current 的第一个tab
    // 3. 再否则 → 用 available 的第一个
    // 4. 最后 → 用列表第一个
    var selectedTrade = targetTrade;
    if (!selectedTrade || displayTrades.indexOf(selectedTrade) === -1 ||
        tradeStates[selectedTrade] === 'locked') {
      selectedTrade = null;
      for (var j = 0; j < displayTrades.length; j++) {
        if (tradeStates[displayTrades[j]] === 'current' ||
            tradeStates[displayTrades[j]] === 'available') {
          selectedTrade = displayTrades[j];
          break;
        }
      }
      if (!selectedTrade && displayTrades.length > 0) {
        selectedTrade = displayTrades[0];
      }
    }

    this.setData({
      trades: displayTrades,
      tradeStates: tradeStates,
      tradeIcons: tradeIcons,
      currentTrade: selectedTrade || '水电',
      _lastDecorationType: decorationType
    });
  },

  /**
   * 刷新tab状态，并自动定位到当前进度对应的工种
   * 如果当前选中的工种已变为completed，自动切换到current/available的工种
   * 如果装修类型发生变化，强制重新加载该类型的验收数据
   */
  refreshTabStatesAndTrade: function() {
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};

    var tradeStates = tradeStageMap.getTradeStatesByStatus(subStageStatus, decorationType);

    // 检测装修类型是否发生了变化
    var typeChanged = (decorationType !== this.data._lastDecorationType);
    if (typeChanged) {
      // 装修类型变化：先保存旧数据，再清空并加载新类型数据
      this.saveResults();
      this.setData({
        _lastDecorationType: decorationType,
        results: {},
        problemPhotos: {},
        problemRemarks: {}
      });
      // 更新可用工种列表（不同类型工种不同）
      this.initTradesAndStates(null);
      this.loadChecklist();
      this.restoreResults();
      this.calcSummary();
      return;
    }

    var currentTrade = this.data.currentTrade;
    var needSwitch = false;

    // 如果当前工种已变为completed或locked，需要切换到当前进度的工种
    if (tradeStates[currentTrade] === 'completed' || tradeStates[currentTrade] === 'locked') {
      needSwitch = true;
    }

    if (needSwitch) {
      // 找到状态为 current 或 available 的第一个工种
      var trades = this.data.trades;
      var newTrade = null;
      for (var i = 0; i < trades.length; i++) {
        if (tradeStates[trades[i]] === 'current' || tradeStates[trades[i]] === 'available') {
          newTrade = trades[i];
          break;
        }
      }
      if (newTrade && newTrade !== currentTrade) {
        this.setData({
          tradeStates: tradeStates,
          currentTrade: newTrade
        });
        this.loadChecklist();
        this.restoreResults();
        this.calcSummary();
        return;
      }
    }

    this.setData({ tradeStates: tradeStates });
  },

  // 前期准备阶段：预览验收内容
  previewChecklist: function() {
    this.setData({ isPrepStage: false });
    this.initTradesAndStates(null);
    this.loadChecklist();
  },

  loadChecklist: function() {
    var trade = this.data.currentTrade;
    var data = checklistData[trade];
    var problemPhotos = this.data.problemPhotos;

    // 系统预设验收项（hasChecklist:false 的工种 data 为 undefined，items 为空数组）
    var items = [];
    if (data && data.items) {
      items = data.items.map(function(item) {
        var photos = problemPhotos[item.id] || [];
        return Object.assign({}, item, {
          photos: photos,
          canAddPhoto: photos.length < 3,
          isCustom: false
        });
      });
    }

    // 追加自定义验收项（hasChecklist:false 工种也支持）
    var prefix = this.getStorageKeyPrefix();
    var customItemsStr = wx.getStorageSync(prefix + 'checklist_custom_' + trade);
    if (customItemsStr) {
      try {
        var customList = JSON.parse(customItemsStr);
        for (var i = 0; i < customList.length; i++) {
          var ci = customList[i];
          var cPhotos = problemPhotos[ci.id] || [];
          items.push({
            id: ci.id,
            name: ci.name,
            desc: '自定义添加的验收项',
            priority: ci.priority || 'normal',
            why_core: '',
            inspect_method: '',
            common_problem: '',
            photos: cPhotos,
            canAddPhoto: cPhotos.length < 3,
            isCustom: true
          });
        }
      } catch (e) {}
    } else {
      // 本地无自定义项缓存，从云端 checklist_custom 集合拉取（异步）
      this._loadCustomFromCloud(trade);
    }

    var coreItems = items.filter(function(item) {
      return item.priority === 'core';
    });

    this.setData({ items: items, coreItems: coreItems });
    this.filterItems();
    this.calcSummary();
  },

  // 从云端拉取 checklistCustom 并写入本地缓存（离线兜底）
  _loadCustomFromCloud: function(trade) {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;
    app.callCloudFunction('checklist', {
      type: 'getChecklistCustom',
      decorationType: decorationType,
      trade: trade
    }).then(function(res) {
      if (that._isUnloaded) return;
      if (res && res.code === 0 && res.data && res.data.items) {
        var prefix = that.getStorageKeyPrefix();
        wx.setStorageSync(prefix + 'checklist_custom_' + trade, JSON.stringify(res.data.items));
        // 仅当当前工种仍一致时重新加载（避免竞态）
        if (that.data.currentTrade === trade) {
          that.loadChecklist();
        }
      }
    }).catch(function(err) {
      console.log('[_loadCustomFromCloud] 拉取失败', err);
    });
  },

  // 获取当前装修类型的存储key前缀
  getStorageKeyPrefix: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    return type + '_';
  },

  // 获取当前内存数据所属类型的存储key前缀
  // 内存中的results/problemPhotos等数据属于_lastDecorationType类型，
  // 而非当前storage中的decoration_type（可能已被切换）
  getDataOwnerPrefix: function() {
    var type = this.data._lastDecorationType || wx.getStorageSync('decoration_type') || 'rough';
    return type + '_';
  },

  // 判断是否为前期准备阶段（新模型：没有任何子阶段被标记为进行中或完成）
  _isPrepStageFromStatus: function(subStageStatus) {
    var stagesData = require('../../data/stages.js');
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var allSubIds = [];
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        allSubIds.push(sub.id);
      });
    });
    if (allSubIds.length === 0) return true;
    for (var i = 0; i < allSubIds.length; i++) {
      var s = subStageStatus[allSubIds[i]];
      if (s === 'in_progress' || s === 'completed') return false;
    }
    return true;
  },

  restoreResults: function() {
    var trade = this.data.currentTrade;
    var prefix = this.getStorageKeyPrefix();
    var saved = wx.getStorageSync(prefix + 'checklist_results_' + trade);
    if (saved) {
      try {
        var parsed = JSON.parse(saved);
        this.setData({
          results: parsed.results || {},
          problemPhotos: parsed.problemPhotos || {},
          problemRemarks: parsed.problemRemarks || {}
        });
      } catch (e) {
        // ignore parse errors
      }
      // 恢复数据后重新加载items，确保照片等数据正确绑定到验收项上
      this.loadChecklist();
      return;
    }
    // 本地无数据，从云端 checklist_results 集合拉取（按 openid + type + trade）
    this._restoreResultsFromCloud(trade);
  },

  // 从云端拉取 checklistResults 并恢复到本地（离线兜底）
  _restoreResultsFromCloud: function(trade) {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
      that.loadChecklist();
      return;
    }
    app.callCloudFunction('checklist', {
      type: 'getChecklistResults',
      decorationType: decorationType,
      trade: trade
    }).then(function(res) {
      if (that._isUnloaded) return;
      if (res && res.code === 0 && res.data) {
        var parsed = {
          results: res.data.results || {},
          problemPhotos: res.data.problemPhotos || {},
          problemRemarks: res.data.problemRemarks || {}
        };
        var prefix = that.getStorageKeyPrefix();
        wx.setStorageSync(prefix + 'checklist_results_' + trade, JSON.stringify(parsed));
        // 仅当当前工种仍一致时恢复（避免竞态：用户已切换到其它工种）
        if (that.data.currentTrade === trade) {
          that.setData({
            results: parsed.results,
            problemPhotos: parsed.problemPhotos,
            problemRemarks: parsed.problemRemarks
          });
          that.loadChecklist();
        }
      } else {
        that.loadChecklist();
      }
    }).catch(function(err) {
      console.log('[restoreResults] 云端拉取失败', err);
      that.loadChecklist();
    });
  },

  saveResults: function() {
    var trade = this.data.currentTrade;
    // 使用数据所属类型的前缀，而非当前storage中的类型
    // 因为内存中的数据属于_lastDecorationType，可能和当前decoration_type不同
    var prefix = this.getDataOwnerPrefix();
    var data = JSON.stringify({
      results: this.data.results,
      problemPhotos: this.data.problemPhotos,
      problemRemarks: this.data.problemRemarks
    });
    wx.setStorageSync(prefix + 'checklist_results_' + trade, data);
    // 同步到云端 checklist_results 集合（按 openid + type + trade 三元组）
    var app = getApp();
    var openid = app.globalData.openid;
    var decorationType = this.data._lastDecorationType || wx.getStorageSync('decoration_type') || 'rough';
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('checklist', {
        type: 'saveChecklistResults',
        decorationType: decorationType,
        trade: trade,
        results: this.data.results,
        problemPhotos: this.data.problemPhotos,
        problemRemarks: this.data.problemRemarks
      }).then(function(res) {
        console.log('[saveResults] checklistResults 已同步', res);
      }).catch(function(err) {
        console.log('[saveResults] checklistResults 同步失败', err);
      });
    }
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

    // 锁定的tab不允许切换
    var state = this.data.tradeStates[trade];
    if (state === 'locked') {
      var hint = tradeStageMap.getLockedHint(trade);
      wx.showToast({ title: hint, icon: 'none', duration: 2000 });
      return;
    }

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
    this.loadRelatedTucao();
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

  // 展开/收起验收项知识卡片
  toggleExpand: function(e) {
    var id = e.currentTarget.dataset.id;
    this.setData({
      expandedId: this.data.expandedId === id ? '' : id
    });
  },

  // 加载关联吐槽
  loadRelatedTucao: function() {
    var that = this;
    var trade = that.data.currentTrade;

    // 直接按subStage匹配（工种名=子阶段名）
    // 兼容旧数据：同时匹配subStage和stage（旧数据stage存的是子阶段名）
    that.setData({ tucaoLoaded: false, relatedTucaos: [], relatedTucaoCount: 0 });

    var db = wx.cloud.database();
    var _ = db.command;

    db.collection('tucao_posts')
      .where(_.or([
        { status: 'normal', subStage: trade },
        { status: 'normal', stage: trade }  // 兼容旧数据
      ]))
      .orderBy('usefulCount', 'desc')
      .limit(3)
      .get().then(function(res) {
        if (that._isUnloaded) return;
        var list = res.data || [];
        // 格式化标签名
        var tagMap = { material:'材料坑', construction:'施工坑', design:'设计坑', contract:'合同坑', aftercare:'售后坑', other:'其他' };
        list = list.map(function(item) {
          var tagKey = item.tag || item.category || 'other';
          item.tagName = tagMap[tagKey] || '其他';
          item.subStageName = item.subStage || item.stage || '';
          return item;
        });
        that.setData({
          relatedTucaos: list,
          relatedTucaoCount: list.length,
          tucaoLoaded: true
        });
      }).catch(function(err) {
        console.log('加载关联吐槽失败:', err);
        that.setData({ tucaoLoaded: true });
      });
  },

  // 跳转到吐槽墙（带阶段筛选）
  // tucaoEnabled=false 时显示友好提示，=true 时恢复跳转
  goTucaoList: function() {
    var app = getApp();
    if (app.globalData.tucaoEnabled) {
      wx.switchTab({ url: '/pages/tucao/index' });
    } else {
      app.showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区，完成后会重新开放，敬请期待后续版本~'
      );
    }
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
    // 完整快照当前验收数据（含 items）。
    // 注意：advanceProgress 会切换到下一工种并重新加载 checklist，导致 this.data 变化，
    // 因此后续构建报告必须使用快照，不能再用 this.data。
    var snapshot = {
      trade: this.data.currentTrade,
      check_mode: mode || this.data.checkMode,
      results: this.data.results,
      summary: this.data.summary,
      problemPhotos: this.data.problemPhotos,
      problemRemarks: this.data.problemRemarks,
      items: this.data.items,
      totalItems: this.data.totalItems || this.data.items.length
    };
    console.log('saveResult', snapshot);

    // 同步到云端（使用快照）
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      var checkedIds = [];
      var uncheckedIds = [];
      var uncertainIds = [];
      var snapItems = snapshot.items;
      var snapResults = snapshot.results;
      for (var i = 0; i < snapItems.length; i++) {
        var id = snapItems[i].id;
        var status = snapResults[id];
        if (status === 'passed') checkedIds.push(id);
        else if (status === 'problem') uncheckedIds.push(id);
        else if (status === 'uncertain') uncertainIds.push(id);
      }
      app.callCloudFunction('checklist', {
        type: 'saveResult',
        trade: snapshot.trade,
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

    // 构建问题项 + 不确定项列表（使用快照，避免被 advanceProgress 切换工种影响）
    var problemItemsList = [];
    var uncertainItemsList = [];
    var items = snapshot.items;
    var results = snapshot.results;
    var problemPhotos = snapshot.problemPhotos;
    var problemRemarks = snapshot.problemRemarks;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (results[item.id] === 'problem') {
        problemItemsList.push({
          item_id: item.id,
          name: item.name,
          note: problemRemarks[item.id] || '',
          photos: problemPhotos[item.id] || []
        });
      } else if (results[item.id] === 'uncertain') {
        uncertainItemsList.push({
          item_id: item.id,
          name: item.name,
          note: problemRemarks[item.id] || '',
          photos: problemPhotos[item.id] || []
        });
      }
    }

    // 云端生成报告（使用快照）
    var app2 = getApp();
    var openid2 = app2.globalData.openid;
    if (openid2 && openid2 !== 'local_dev_user' && app2.globalData.cloudAvailable !== false) {
      var total = snapshot.summary.passed + snapshot.summary.problem + snapshot.summary.uncertain;
      var passRate = total > 0 ? Math.round((snapshot.summary.passed / total) * 1000) / 10 : 0;
      app2.callCloudFunction('checklist', {
        type: 'generateReport',
        trade: snapshot.trade,
        check_mode: snapshot.check_mode,
        summary: {
          passed: snapshot.summary.passed,
          problem: snapshot.summary.problem,
          uncertain: snapshot.summary.uncertain,
          total: total,
          pass_rate: passRate
        },
        problem_items: problemItemsList,
        uncertain_items: uncertainItemsList
      }).then(function(res) {
        console.log('验收报告已生成到云端', res);
      }).catch(function(err) {
        console.log('验收报告云端生成失败', err);
      });
    }

    // 保存报告数据到本地存储，供报告页读取（按装修类型隔离，使用快照）
    var prefix = this.getDataOwnerPrefix();
    var decorationType = this.data._lastDecorationType || wx.getStorageSync('decoration_type') || 'rough';
    var reportDate = this._formatDate(new Date());
    var reportData = {
      trade: snapshot.trade,
      check_mode: snapshot.check_mode,
      summary: snapshot.summary,
      results: snapshot.results,
      problemPhotos: snapshot.problemPhotos,
      problemRemarks: snapshot.problemRemarks,
      items: snapshot.items,
      report_date: reportDate
    };
    wx.setStorageSync(prefix + 'latest_report', reportData);

    // 构建 checkResults 汇总（与 result.js saveToLocal 结构一致），合并到本地缓存
    var crCheckedIds = [];
    var crUncheckedIds = [];
    var crUncertainIds = [];
    var crRedCount = 0, crYellowCount = 0, crGreenCount = 0;
    var crItems = snapshot.items;
    var crResults = snapshot.results;
    for (var ci = 0; ci < crItems.length; ci++) {
      var cId = crItems[ci].id;
      var cStatus = crResults[cId];
      if (cStatus === 'passed') crCheckedIds.push(cId);
      else if (cStatus === 'problem') {
        crUncheckedIds.push(cId);
        if (crItems[ci].level === 'red') crRedCount++;
        else if (crItems[ci].level === 'yellow') crYellowCount++;
        else crGreenCount++;
      }
      else if (cStatus === 'uncertain') crUncertainIds.push(cId);
    }
    var allCheckResults = wx.getStorageSync(prefix + 'checkResults') || {};
    allCheckResults[snapshot.trade] = {
      trade: snapshot.trade,
      uncheckedCount: snapshot.summary.problem || 0,
      uncertainCount: snapshot.summary.uncertain || 0,
      redCount: crRedCount,
      yellowCount: crYellowCount,
      greenCount: crGreenCount,
      date: reportDate,
      checked: crCheckedIds.join(','),
      unchecked: crUncheckedIds.join(','),
      uncertain: crUncertainIds.join(',')
    };
    wx.setStorageSync(prefix + 'checkResults', allCheckResults);

    // 同步到云端独立集合（替代 pushAllToCloud，拆分 user_data 大文档）
    var crApp = getApp();
    var crOpenid = crApp.globalData.openid;
    if (crOpenid && crOpenid !== 'local_dev_user' && crApp.globalData.cloudAvailable !== false) {
      crApp.callCloudFunction('checklist', {
        type: 'saveLatestReport',
        decorationType: decorationType,
        reportData: reportData
      }).then(function(res) {
        console.log('[saveResult] latestReport 已同步', res);
      }).catch(function(err) {
        console.log('[saveResult] latestReport 同步失败', err);
      });
      crApp.callCloudFunction('checklist', {
        type: 'saveCheckResults',
        decorationType: decorationType,
        results: allCheckResults
      }).then(function(res) {
        console.log('[saveResult] checkResults 已同步', res);
      }).catch(function(err) {
        console.log('[saveResult] checkResults 同步失败', err);
      });
    }

    // 推进进度（会切换到下一工种，但报告数据已用快照保存完毕，不受影响）
    // 有问题项或不确定项说明验收未通过，不推进到下一阶段
    var checkedCount = snapshot.summary.checked || 0;
    var problemCount = snapshot.summary.problem || 0;
    var uncertainCount = snapshot.summary.uncertain || 0;
    if (checkedCount >= snapshot.totalItems && problemCount === 0 && uncertainCount === 0) {
      this.advanceProgress(snapshot.trade);
    }

    // 手机号授权引导（A2首次验收 / B2持续验收）
    var completedSubs = wx.getStorageSync(prefix + 'completedSubs') || [];
    phoneAuth.checkAndShow(this, 'a2_checklist_first', { checklistCount: completedSubs.length });
    phoneAuth.checkAndShow(this, 'b2_checklist', { checklistCount: completedSubs.length });

    // 跳转到验收总结报告页
    wx.navigateTo({
      url: '/pages/checklist/report'
    });
  },

  _formatDate: function(date) {
    var y = date.getFullYear();
    var m = date.getMonth() + 1;
    var d = date.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
  },

  /**
   * 验收完成后推进进度到下一个子阶段
   * 使用 tradeStageMap 替代原来的硬编码映射
   */
  advanceProgress: function(trade) {
    var stagesData = require('../../data/stages.js');
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    // 通过映射表获取工种对应的子阶段信息
    var tradeInfo = tradeStageMap.getTradeInfo(trade);
    if (!tradeInfo) return;

    var subId = tradeInfo.subId;
    if (!subId) return;

    // 新模型：将该子阶段标记为已完成
    var typePrefix = this.getDataOwnerPrefix();
    var subStageStatus = wx.getStorageSync(typePrefix + 'subStageStatus') || {};
    subStageStatus[subId] = 'completed';
    wx.setStorageSync(typePrefix + 'subStageStatus', subStageStatus);

    // 同步到云端
    var app = getApp();
    app.pushAllToCloud();

    // 刷新tab状态
    this.refreshTabStatesAndTrade();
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
        var tempPaths = res.tempFilePaths;

        // 上传图片到云存储
        var app = getApp();
        var openid = app.globalData.openid || '';
        if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
          // 无云端环境，直接保存临时路径（可能重启后失效）
          var photos = that.data.problemPhotos[id] || [];
          var newPhotos = photos.concat(tempPaths);
          var problemPhotos = that.data.problemPhotos;
          problemPhotos[id] = newPhotos;
          that.setData({ problemPhotos: problemPhotos });
          that.updateItemPhotos(id, newPhotos);
          that.saveResults();
          return;
        }

        // 逐张上传到云存储
        var uploadPromises = tempPaths.map(function(tempPath, index) {
          return new Promise(function(resolve, reject) {
            var cloudPath = 'checklist/' + Date.now() + '_' + id + '_' + index + '_' + Math.random().toString(36).substr(2, 9) + '.jpg';
            wx.cloud.uploadFile({
              cloudPath: cloudPath,
              filePath: tempPath,
              success: function(uploadRes) {
                resolve(uploadRes.fileID);
              },
              fail: function(err) {
                console.error('验收图片上传失败:', err);
                reject(err);
              }
            });
          });
        });

        Promise.all(uploadPromises).then(function(cloudFileIDs) {
          var photos = that.data.problemPhotos[id] || [];
          var newPhotos = photos.concat(cloudFileIDs);
          var problemPhotos = that.data.problemPhotos;
          problemPhotos[id] = newPhotos;
          that.setData({ problemPhotos: problemPhotos });
          that.updateItemPhotos(id, newPhotos);
          that.saveResults();
        }).catch(function(err) {
          console.error('部分图片上传失败，使用本地路径:', err);
          // 上传失败时回退到临时路径
          var photos = that.data.problemPhotos[id] || [];
          var newPhotos = photos.concat(tempPaths);
          var problemPhotos = that.data.problemPhotos;
          problemPhotos[id] = newPhotos;
          that.setData({ problemPhotos: problemPhotos });
          that.updateItemPhotos(id, newPhotos);
          that.saveResults();
        });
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
  },

  // 添加自定义验收项 - 打开弹窗
  onAddCustomItem: function() {
    this.setData({
      showCustomPopup: true,
      customPopupPriority: 'core',
      customPopupName: '',
      customPopupCanConfirm: false
    });
  },

  // 选择优先级
  onSelectPriority: function(e) {
    this.setData({ customPopupPriority: e.currentTarget.dataset.priority });
  },

  // 输入名称
  onCustomPopupInput: function(e) {
    this.setData({
      customPopupName: e.detail.value,
      customPopupCanConfirm: !!(e.detail.value || '').trim()
    });
  },

  // 确认添加
  confirmCustomItem: function() {
    var name = (this.data.customPopupName || '').trim();
    if (!name) return;
    var priority = this.data.customPopupPriority || 'core';
    this.closeCustomPopup();
    var trade = this.data.currentTrade;
    var prefix = this.getDataOwnerPrefix();
    var customId = 'custom_' + trade + '_' + Date.now();
    var customItemsStr = wx.getStorageSync(prefix + 'checklist_custom_' + trade) || '[]';
    var customList;
    try { customList = JSON.parse(customItemsStr); } catch (e) { customList = []; }
    customList.push({ id: customId, name: name, priority: priority });
    wx.setStorageSync(prefix + 'checklist_custom_' + trade, JSON.stringify(customList));
    // 同步到云端 checklist_custom 集合（按 openid + type + trade）
    this._saveChecklistCustomToCloud(trade, customList);
    this.loadChecklist();
    this.restoreResults();
    wx.showToast({ title: '已添加', icon: 'success' });
  },

  // 同步 checklistCustom 到云端 checklist_custom 集合
  _saveChecklistCustomToCloud: function(trade, items) {
    var app = getApp();
    var openid = app.globalData.openid;
    var decorationType = this.data._lastDecorationType || wx.getStorageSync('decoration_type') || 'rough';
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;
    app.callCloudFunction('checklist', {
      type: 'saveChecklistCustom',
      decorationType: decorationType,
      trade: trade,
      items: items
    }).then(function(res) {
      console.log('[_saveChecklistCustomToCloud] 已同步', res);
    }).catch(function(err) {
      console.log('[_saveChecklistCustomToCloud] 同步失败', err);
    });
  },

  // 关闭弹窗
  closeCustomPopup: function() {
    this.setData({ showCustomPopup: false });
  },

  // 阻止冒泡（弹窗内部点击不关闭）
  stopPropagation: function() {},

  // 删除自定义验收项
  onRemoveCustomItem: function(e) {
    var itemId = e.currentTarget.dataset.id;
    var that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定删除这个自定义验收项吗？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          var trade = that.data.currentTrade;
          var prefix = that.getDataOwnerPrefix();
          var customItemsStr = wx.getStorageSync(prefix + 'checklist_custom_' + trade) || '[]';
          var customList;
          try { customList = JSON.parse(customItemsStr); } catch (e) { customList = []; }
          var newList = customList.filter(function(item) { return item.id !== itemId; });
          wx.setStorageSync(prefix + 'checklist_custom_' + trade, JSON.stringify(newList));
          // 同步到云端 checklist_custom 集合（按 openid + type + trade）
          that._saveChecklistCustomToCloud(trade, newList);
          // 清除该自定义项的勾选状态
          var results = that.data.results;
          if (results[itemId]) { delete results[itemId]; }
          var problemRemarks = that.data.problemRemarks;
          if (problemRemarks[itemId]) { delete problemRemarks[itemId]; }
          var problemPhotos = that.data.problemPhotos;
          if (problemPhotos[itemId]) { delete problemPhotos[itemId]; }
          that.setData({ results: results, problemRemarks: problemRemarks, problemPhotos: problemPhotos });
          that.saveResults();
          that.loadChecklist();
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      path: '/pages/checklist/checklist'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      query: ''
    };
  }
});
