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
    // Share
    showSharePopup: false,
    shareMode: 'amount', // 'amount' | 'percent'
    shareShowBudget: true,
    shareStages: [],
    shareGenerating: false,
    canvasWidth: 375,
    canvasHeight: 667,
    // V1.14 家庭共享状态
    familyShared: false,
    // V1.15 记账页视图切换：bill=记账账单 | shopping=采购清单
    viewMode: 'bill',
    shoppingCheckedCount: 0
  },

  onLoad: function () {
    this.migrateOldRecords();
    this.loadLocalData();
  },

  onShow: function () {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    // V1.14：刷新家庭共享状态
    this.setData({ familyShared: !!getApp().globalData.family_id });
    // V1.17：进度页采购入口跳转 → 自动切到采购清单视图
    var wantShopping = wx.getStorageSync('bookkeeping_view_mode') === 'shopping';
    if (wantShopping) {
      wx.removeStorageSync('bookkeeping_view_mode');
      this.setData({ viewMode: 'shopping' });
    }
    if (this.data.viewMode === 'shopping') {
      // 清单视图：从详情页返回后刷新勾选状态
      var panel = this.selectComponent('#shoppingPanel');
      if (panel) panel.refresh();
    } else {
      this.loadLocalData();
      this.loadCloudData();
    }
  },

  // 💰记账账单 | 🛒采购清单 切换
  onSwitchView: function (e) {
    var mode = e.currentTarget.dataset.mode;
    if (mode === this.data.viewMode) return;
    this.setData({ viewMode: mode });
    if (mode === 'shopping') {
      var panel = this.selectComponent('#shoppingPanel');
      if (panel) panel.refresh();
    } else {
      this.loadLocalData();
    }
  },

  // 清单勾选统计回调（预留：后续与记账预算联动）
  onShoppingCheckedChange: function (e) {
    this.setData({ shoppingCheckedCount: (e.detail && e.detail.checkedCount) || 0 });
  },

  onUnload: function() {
    this._isUnloaded = true;
  },

  // Migrate old records that don't have stage field
  migrateOldRecords: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var needMigrate = false;
    var stages = stagesData.getStages(typePrefix);

    for (var i = 0; i < records.length; i++) {
      if (!records[i].stage) {
        records[i].stage = '其他';
        needMigrate = true;
      }
      if (!records[i].images) {
        records[i].images = [];
      }
      // backfill stage_id（按 stage 名反查，含历史名映射）
      if (!records[i].stage_id && records[i].stage && records[i].stage !== '其他') {
        var resolvedId = stagesData.resolveStageIdByName(records[i].stage, typePrefix);
        if (resolvedId) {
          records[i].stage_id = resolvedId;
          needMigrate = true;
        }
      } else if (records[i].stage_id) {
        // 旧格式 stage_id（如 stage_1）补全为带 type 前缀的全局 id
        var normalized = stagesData.normalizeStageId(records[i].stage_id, typePrefix);
        if (normalized && normalized !== records[i].stage_id) {
          records[i].stage_id = normalized;
          needMigrate = true;
        }
      }
      // backfill sub_stage_id by category name within the stage
      if (!records[i].sub_stage_id && records[i].category && records[i].stage_id) {
        for (var j = 0; j < stages.length; j++) {
          if (stages[j].id === records[i].stage_id) {
            for (var k = 0; k < stages[j].sub_stages.length; k++) {
              if (stages[j].sub_stages[k].name === records[i].category) {
                records[i].sub_stage_id = stages[j].sub_stages[k].id;
                needMigrate = true;
                break;
              }
            }
            break;
          }
        }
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
    this.setData({ records: records.slice(0, 3) });

    // Calculate stage statistics
    this.calcStageStats(records);

    // Load budget data from unified storage（按装修类型分键）
    var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');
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
      if (self._isUnloaded) return;
      if (res.code === 0) {
        var data = { today: res.today, month: res.month, total: res.total };
        self.setData(data);
        wx.setStorageSync(typePrefix + "_bookkeepingSummary", data);
        // Recalculate budget with updated total（按装修类型分键）
        var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');
        if (savedBudget && savedBudget.totalBudget > 0) {
          var totalSpent = res.total || 0;
          self.setData({
            hasBudget: true,
            budgetTotal: savedBudget.totalBudget,
            budgetSpent: totalSpent,
            budgetRemain: savedBudget.totalBudget - totalSpent,
            budgetOver: totalSpent > savedBudget.totalBudget
          });
        }
      }
    }).catch(function () {});

    // Load ALL records for stage stats calculation (large page_size)
    app.callCloudFunction("bookkeeping", { type: "list", openid, page: 1, page_size: 100 }).then(function (res) {
      if (self._isUnloaded) return;
      if (res.code === 0) {
        var cloudRecords = self.formatRecords(res.list);
        // Recalculate stage stats with cloud records
        self.calcStageStats(cloudRecords);
        // Show recent 3 records
        self.setData({ records: cloudRecords.slice(0, 3) });
      }
    }).catch(function () {});

    // 预算兜底拉取：本地无预算数据时，从 budgets 集合拉取并写回本地 + 补齐 budget_data 集合
    // 修复多端不同步问题（budget_data 集合可能为空，但 budgets 集合由 set 直接 await 写入，一定有数据）
    self.fetchBudgetFallback(app, openid, typePrefix);
  },

  // 预算兜底拉取：本地 storage 无预算时，从 budgets 集合恢复预算数据
  // 还原为本地 budgetData 结构 {totalBudget, stageBudgets, stageDisplay}，写回本地并补齐 budget_data 集合
  fetchBudgetFallback: function (app, openid, typePrefix) {
    var self = this;
    var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');
    if (savedBudget && savedBudget.totalBudget > 0) return; // 本地已有预算，无需兜底

    app.callCloudFunction("budget", { type: "get", openid: openid }).then(function (res) {
      if (self._isUnloaded) return;
      if (res.code === 0 && res.total_budget > 0) {
        var budgetData = {
          totalBudget: res.total_budget,
          stageBudgets: res.stage_budgets || {},
          stageDisplay: res.stage_display || {}
        };
        // 写回本地 storage
        wx.setStorageSync(typePrefix + '_budgetData', budgetData);
        // 刷新预算显示
        var totalSpent = self.data.total || 0;
        self.setData({
          hasBudget: true,
          budgetTotal: budgetData.totalBudget,
          budgetSpent: totalSpent,
          budgetRemain: budgetData.totalBudget - totalSpent,
          budgetPercent: budgetData.totalBudget > 0 ? Math.min(100, Math.round(totalSpent / budgetData.totalBudget * 100)) : 0,
          budgetOver: totalSpent > budgetData.totalBudget
        });
        // 重算阶段统计（含预算数据）
        var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
        self.calcStageStats(self.formatRecords(records));
        // 补齐 budget_data 集合，保证后续 pullCloudData 能拉到
        app.pushAllToCloud();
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

  // Calculate stage statistics — 按 stage_id 聚合，fallback 到 stage_name + 历史名映射
  // 这是修复"历史旧阶段名未统计到阶段花费汇总"的核心逻辑
  calcStageStats: function (records) {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    // 按装修类型分键读取预算数据，与 collectAllLocalData 同步链路保持一致
    var savedBudget = wx.getStorageSync(type + '_budgetData');
    var stageBudgets = (savedBudget && savedBudget.stageBudgets) || {};
    var OTHER_KEY = '_other';

    // statsMap 按 stage_id keyed
    var statsMap = {};
    stages.forEach(function (s) {
      statsMap[s.id] = { total: 0, subs: {} };
      s.sub_stages.forEach(function (sub) {
        statsMap[s.id].subs[sub.id] = { name: sub.name, spent: 0 };
      });
    });
    statsMap[OTHER_KEY] = { total: 0, subs: {} };

    // Aggregate records
    records.forEach(function (r) {
      var amt = Number(r.amount) || 0;
      var stageId = r.stage_id || '';
      var stageName = r.stage || '';
      var subStageId = r.sub_stage_id || '';
      var catName = r.category || '';

      // 优先用 stage_id；缺失时 fallback 到 stage_name + 历史名映射
      if (!stageId) {
        if (stageName && stageName !== '其他') {
          stageId = stagesData.resolveStageIdByName(stageName, type) || '';
        }
      } else {
        // 旧格式 stage_id 补全前缀
        stageId = stagesData.normalizeStageId(stageId, type);
      }
      if (!stageId || !statsMap[stageId]) {
        stageId = OTHER_KEY;
      }

      // sub_stage_id fallback：按 category 名在所属 stage 中反查
      if (!subStageId && catName && stageId !== OTHER_KEY) {
        for (var i = 0; i < stages.length; i++) {
          if (stages[i].id === stageId) {
            for (var j = 0; j < stages[i].sub_stages.length; j++) {
              if (stages[i].sub_stages[j].name === catName) {
                subStageId = stages[i].sub_stages[j].id;
                break;
              }
            }
            break;
          }
        }
      }
      if (!subStageId) subStageId = '_unknown';

      statsMap[stageId].total += amt;
      if (!statsMap[stageId].subs[subStageId]) {
        statsMap[stageId].subs[subStageId] = { name: catName || '其他', spent: 0 };
      }
      statsMap[stageId].subs[subStageId].spent += amt;
    });

    // Build stageStats array - always show all stages
    var stageStats = [];
    stages.forEach(function (s) {
      var stat = statsMap[s.id];
      if (!stat) return;
      // Budget lookup: 优先按 stage_id（新格式），fallback 到 stage_name（旧格式）
      var budget = stageBudgets[s.id] || stageBudgets[s.name] || {};
      var subItems = [];
      var stageBudget = 0;
      s.sub_stages.forEach(function (sub) {
        // V1.14：累加后截断到小数点后2位，避免浮点数精度问题
        var spent = Math.round(((stat.subs[sub.id] && stat.subs[sub.id].spent) || 0) * 100) / 100;
        // Budget lookup: 优先按 sub_stage_id（新），fallback 到 sub_stage name（旧）
        var subBudget = 0;
        if (budget[sub.id] !== undefined) {
          subBudget = Number(budget[sub.id]) || 0;
        } else if (budget[sub.name] !== undefined) {
          subBudget = Number(budget[sub.name]) || 0;
        }
        stageBudget += subBudget;
        subItems.push({
          id: sub.id,
          name: sub.name,
          spent: spent,
          budget: subBudget,
          diff: Math.round((spent - subBudget) * 100) / 100
        });
      });
      // V1.14：累加后截断到小数点后2位
      var stageTotal = Math.round(stat.total * 100) / 100;
      stageBudget = Math.round(stageBudget * 100) / 100;
      stageStats.push({
        id: s.id,
        name: s.name,
        icon: s.icon,
        spent: stageTotal,
        budget: stageBudget,
        diff: Math.round((stageTotal - stageBudget) * 100) / 100,
        subs: subItems
      });
    });

    // Add "其他" if has data
    var otherStat = statsMap[OTHER_KEY];
    if (otherStat && otherStat.total > 0) {
      var otherTotal = Math.round(otherStat.total * 100) / 100;
      var otherSubs = [];
      for (var k in otherStat.subs) {
        if (otherStat.subs[k].spent > 0) {
          var subSpent = Math.round(otherStat.subs[k].spent * 100) / 100;
          otherSubs.push({ id: k, name: otherStat.subs[k].name, spent: subSpent, budget: 0, diff: subSpent });
        }
      }
      stageStats.push({
        id: OTHER_KEY,
        name: '其他',
        icon: '📋',
        spent: otherTotal,
        budget: 0,
        diff: otherTotal,
        subs: otherSubs
      });
    }

    this.setData({ stageStats: stageStats });
  },

  onStageToggle: function (e) {
    var stage = e.currentTarget.dataset.stage;
    this.setData({ expandedStage: this.data.expandedStage === stage ? '' : stage });
  },

  onStageStatTap: function (e) {
    var stageId = e.currentTarget.dataset.stageId;
    var stageName = e.currentTarget.dataset.stage;
    wx.navigateTo({ url: '/pages/bookkeeping/list?stage_id=' + encodeURIComponent(stageId || '') + '&stage=' + encodeURIComponent(stageName || '') });
  },

  onSubStatTap: function (e) {
    var stageId = e.currentTarget.dataset.stageId;
    var stageName = e.currentTarget.dataset.stage;
    var subStageId = e.currentTarget.dataset.subStageId;
    var category = e.currentTarget.dataset.category;
    wx.navigateTo({ url: '/pages/bookkeeping/list?stage_id=' + encodeURIComponent(stageId || '') + '&stage=' + encodeURIComponent(stageName || '') + '&sub_stage_id=' + encodeURIComponent(subStageId || '') + '&category=' + encodeURIComponent(category || '') });
  },

  onViewAll: function () {
    wx.navigateTo({ url: '/pages/bookkeeping/list' });
  },

  // ===== Share Account Book =====
  onShareTap: function () {
    // Build shareStages from current stageStats（含 id，便于 wx:key 唯一化）
    var shareStages = this.data.stageStats.map(function (s) {
      return { id: s.id || s.name, name: s.name, spent: s.spent, budget: s.budget, selected: true };
    });
    this.setData({ showSharePopup: true, shareStages: shareStages, shareMode: 'amount', shareShowBudget: true });
  },

  onSharePopupClose: function () {
    this.setData({ showSharePopup: false });
  },

  onPopupContentTap: function () {
    // 阻止冒泡到 mask，防止点击弹窗内容区域时关闭弹窗
  },

  onShareModeChange: function (e) {
    this.setData({ shareMode: e.currentTarget.dataset.mode });
  },

  onShareBudgetToggle: function () {
    this.setData({ shareShowBudget: !this.data.shareShowBudget });
  },

  onShareStageToggle: function (e) {
    var idx = e.currentTarget.dataset.index;
    var key = 'shareStages[' + idx + '].selected';
    var obj = {};
    obj[key] = !this.data.shareStages[idx].selected;
    this.setData(obj);
  },

  onGenerateShare: function () {
    var selectedStages = this.data.shareStages.filter(function (s) { return s.selected; });
    if (selectedStages.length === 0) {
      wx.showToast({ title: '请至少选择一个阶段', icon: 'none' });
      return;
    }
    this.setData({ showSharePopup: false, shareGenerating: true });

    var that = this;
    // 先计算目标尺寸并设置，等 Canvas 渲染后再绘制
    var showBudget = this.data.shareShowBudget;
    var budgetTotal = this.data.budgetTotal;
    var stageItemH = showBudget ? 64 : 44;
    var summaryH = showBudget && budgetTotal > 0 ? 78 : 50;
    var contentH = selectedStages.length * stageItemH;
    var targetH = 90 + 20 + contentH + 20 + summaryH + 70;

    that.setData({ canvasWidth: 375, canvasHeight: targetH }, function () {
      setTimeout(function () {
        that._drawShareImage(selectedStages, function (err, tempPath) {
          that.setData({ shareGenerating: false });
          if (err || !tempPath) {
            wx.showToast({ title: '生成失败，请重试', icon: 'none' });
            return;
          }
          wx.navigateTo({ url: '/pages/bookkeeping/share-preview?path=' + encodeURIComponent(tempPath) });
        });
      }, 100);
    });
  },

  _drawShareImage: function (selectedStages, callback) {
    var that = this;
    var mode = this.data.shareMode;
    var showBudget = this.data.shareShowBudget;
    var totalSpent = this.data.total;
    var budgetTotal = this.data.budgetTotal;
    var budgetRemain = this.data.budgetRemain;

    var width = 375;
    var headerH = 90;
    var stageItemH = showBudget ? 64 : 44; // 预算行多20px
    var summaryH = showBudget && budgetTotal > 0 ? 78 : 50;
    var footerH = 70;
    var padding = 20;
    var contentH = selectedStages.length * stageItemH;
    var height = headerH + padding + contentH + padding + summaryH + footerH;

    var ctx = wx.createCanvasContext('shareCanvas', that);

    // Background
    ctx.setFillStyle('#FFFFFF');
    ctx.fillRect(0, 0, width, height);

    // Header gradient
    var grd = ctx.createLinearGradient(0, 0, width, headerH);
    grd.addColorStop(0, '#1E40AF');
    grd.addColorStop(1, '#3B82F6');
    ctx.setFillStyle(grd);
    ctx.fillRect(0, 0, width, headerH);

    // Header text
    ctx.setFillStyle('#FFFFFF');
    ctx.setFontSize(22);
    ctx.setTextAlign('left');
    ctx.fillText('装明白', padding, 38);
    ctx.setFontSize(12);
    ctx.setFillStyle('rgba(255,255,255,0.8)');
    ctx.fillText('我的装修花费一览', padding, 60);

    // Date
    var now = new Date();
    var dateStr = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    ctx.fillText(dateStr, width - padding, 60);

    // Stage bars
    var y = headerH + padding;
    var barMaxW = width - padding * 2 - 100;
    var maxSpent = 0;
    selectedStages.forEach(function (s) { if (s.spent > maxSpent) maxSpent = s.spent; });
    if (maxSpent === 0) maxSpent = 1;

    var stageColors = [
      { bar: '#0EA5E9', bg: '#F0F9FF' },
      { bar: '#3B82F6', bg: '#EFF6FF' },
      { bar: '#F97316', bg: '#FFF7ED' },
      { bar: '#8B5CF6', bg: '#F5F3FF' },
      { bar: '#059669', bg: '#ECFDF5' },
      { bar: '#EC4899', bg: '#FDF2F8' },
    ];

    selectedStages.forEach(function (s, i) {
      var color = stageColors[i % stageColors.length];
      var barW = Math.max(4, (s.spent / maxSpent) * barMaxW);

      // Stage name
      ctx.setFillStyle('#1a1a1a');
      ctx.setFontSize(13);
      ctx.setTextAlign('left');
      var nameText = s.name;
      if (nameText.length > 6) nameText = nameText.substring(0, 5) + '…';
      ctx.fillText(nameText, padding, y + 14);

      // Amount or percent
      ctx.setTextAlign('right');
      ctx.setFontSize(13);
      ctx.setFillStyle(color.bar);
      if (mode === 'percent') {
        var pct = totalSpent > 0 ? Math.round(s.spent / totalSpent * 100) : 0;
        ctx.fillText(pct + '%', width - padding, y + 14);
      } else {
        ctx.fillText('¥' + that._formatNum(s.spent), width - padding, y + 14);
      }

      // Bar background
      ctx.setFillStyle(color.bg);
      var barX = padding;
      var barY = y + 22;
      ctx.fillRect(barX, barY, barMaxW, 8);

      // Bar fill
      var barGrd = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      barGrd.addColorStop(0, color.bar);
      barGrd.addColorStop(1, color.bar);
      ctx.setFillStyle(barGrd);
      // Rounded bar
      that._fillRoundRect(ctx, barX, barY, barW, 8, 4);

      // Budget line
      if (showBudget && s.budget > 0) {
        ctx.setFillStyle('#A8A29E');
        ctx.setFontSize(9);
        ctx.setTextAlign('left');
        if (mode === 'percent') {
          var budgetPct = totalSpent > 0 ? Math.round(s.budget / totalSpent * 100) : 0;
          ctx.fillText('预算 ' + budgetPct + '%', padding, barY + 20);
        } else {
          ctx.fillText('预算 ¥' + that._formatNum(s.budget) + ' · 剩余 ¥' + that._formatNum(Math.max(0, s.budget - s.spent)), padding, barY + 20);
        }
      }

      y += stageItemH;
    });

    // Summary section
    y += padding - 10;
    ctx.setStrokeStyle('#E7E5E4');
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 20;
    ctx.setFillStyle('#1a1a1a');
    ctx.setFontSize(15);
    ctx.setTextAlign('left');
    ctx.fillText('合计花费', padding, y);
    ctx.setFillStyle('#1E40AF');
    ctx.setFontSize(20);
    ctx.setTextAlign('right');
    if (mode === 'percent') {
      ctx.fillText('100%', width - padding, y);
    } else {
      ctx.fillText('¥' + that._formatNum(totalSpent), width - padding, y);
    }

    if (showBudget && budgetTotal > 0) {
      y += 18;
      ctx.setFillStyle('#A8A29E');
      ctx.setFontSize(11);
      ctx.setTextAlign('left');
      ctx.fillText('总预算 ¥' + that._formatNum(budgetTotal), padding, y);
      ctx.setFillStyle('#059669');
      ctx.setTextAlign('right');
      ctx.fillText('剩余 ¥' + that._formatNum(Math.max(0, budgetRemain)), width - padding, y);
    }

    // Footer
    var footerY = height - footerH;
    ctx.setFillStyle('#FAFAF9');
    ctx.fillRect(0, footerY, width, footerH);
    ctx.setStrokeStyle('#f0f0f0');
    ctx.beginPath();
    ctx.moveTo(0, footerY);
    ctx.lineTo(width, footerY);
    ctx.stroke();

    ctx.setFillStyle('#1a1a1a');
    ctx.setFontSize(12);
    ctx.setTextAlign('left');
    ctx.fillText('装明白 · 装修避坑管家', padding, footerY + 24);
    ctx.setFillStyle('#A8A29E');
    ctx.setFontSize(10);
    ctx.fillText('长按识别小程序码，开始你的装修记账', padding, footerY + 42);

    // QR code - 直接绘制本地图片
    var qrSize = 50;
    ctx.drawImage('/images/zmb.png', width - padding - qrSize, footerY + 10, qrSize, qrSize);

    // 提交绘制
    that._finishCanvas(ctx, width, height, callback);
  },

  _finishCanvas: function (ctx, width, height, callback) {
    var that = this;
    ctx.draw(false, function () {
      setTimeout(function () {
        wx.canvasToTempFilePath({
          canvasId: 'shareCanvas',
          x: 0, y: 0,
          width: width, height: height,
          destWidth: width * 2, destHeight: height * 2,
          success: function (res) {
            callback(null, res.tempFilePath);
          },
          fail: function (err) {
            console.error('canvasToTempFilePath fail:', err);
            callback(err);
          }
        }, that);
      }, 300);
    });
  },

  _fillRoundRect: function (ctx, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  },

  _formatNum: function (num) {
    // V1.14：保留小数点后2位精度，避免整数化丢失金额小数
    num = Math.round(Number(num) * 100) / 100;
    if (num >= 10000) {
      var wan = num / 10000;
      return (wan === Math.floor(wan) ? wan.toFixed(0) : wan.toFixed(1)) + '万';
    }
    // 整数显示无小数，非整数显示2位小数
    if (num === Math.floor(num)) {
      num = Math.floor(num);
      return num.toLocaleString ? num.toLocaleString() : num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    return num.toFixed(2);
  },

  // 格式化记录日期显示
  formatRecords: function (records) {
    var app = getApp();
    var currentOpenid = app.globalData.openid;
    records.forEach(function (r) {
      // 规范化阶段/子阶段显示名（历史旧名 → 当前名，保证改名后显示一致）
      stagesData.normalizeRecordDisplay(r);
      if (r.date) {
        // ISO 格式：2026-06-19T00:00:00.000Z
        if (r.date.indexOf('T') !== -1) {
          // 直接从字符串提取日期和时间部分，避免时区转换问题
          var datePart = r.date.split('T')[0]; // YYYY-MM-DD
          var timePart = r.date.split('T')[1]; // HH:mm:ss.sssZ
          var timeStr = '';
          if (timePart) {
            // 提取时分：取时间部分前5个字符 HH:mm
            var hm = timePart.substring(0, 5);
            // 如果时分不是 00:00，则显示
            if (hm !== '00:00') {
              timeStr = ' ' + hm;
            }
          }
          r.dateDisplay = datePart + timeStr;
        } else if (r.date.indexOf(' ') !== -1 && r.date.indexOf(':') !== -1) {
          // 已格式化：YYYY-MM-DD HH:mm
          r.dateDisplay = r.date;
        } else {
          // 纯日期：YYYY-MM-DD
          r.dateDisplay = r.date;
        }
      }
      // V1.14 G-3：家庭共享记账归属人显示（非本人记录才显示）
      // V1.14 修复：bookkeeping 集合用 openid（无下划线），需兼容两种字段
      r.showOwner = !r.is_self && !!r.owner_name && (r._openid || r.openid) !== currentOpenid;
    });
    return records;
  },

  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修记账，一起装个家',
      path: '/pages/bookkeeping/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修记账，一起装个家',
      query: ''
    };
  }
});
