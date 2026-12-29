var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');
var sfData = require('../../data/softFurnishing.js');
var todoStore = require('../../data/todoStore.js');

// 施工阶段子阶段详情数据
var subStageDetails = require("../../data/subStageDetails.js");

var phoneAuth = require('../../utils/phone-auth.js');

Page({
  data: {
    stageId: '',
    subId: '',
    subStage: null,
    stageName: '',
    details: null,
    status: 'locked',
    dayCount: 0,
    collapsed: { what: false, check: false, next: false },
    // 前期准备阶段专用
    isPrep: false,
    prepSubStages: [],
    prepNextPreparations: [],
    prepCollapsed: {},
    // 软装清单专用
    isSoftFurnishing: false,
    sfCategories: [],
    sfCollapsed: {},
    sfProgress: { total: 0, completed: 0 },
    // 软装清单自定义弹窗
    showSfPopup: false,
    sfPopupPriority: 'must',
    sfPopupName: '',
    sfPopupCatId: '',
    sfPopupCanConfirm: false,
    // 吐槽数量（该子阶段相关）
    tucaoCount: 0,
    // 自定义子阶段
    isCustom: false,
    // 内容编辑弹窗
    showContentEditor: false,
    editWhatToDo: '',
    editHowToCheck: '',
    editNextPrepare: '',
    editTrade: '',
    // 开工日期录入弹窗（首次开始施工 / 前期准备标记完成时触发）
    showStartPopup: false,
    startPopupDate: '',      // 用户选择的开工日期（YYYY-MM-DD）
    startPopupToday: '',     // 今天日期，用于picker的end
    startPopupDefault: '',   // 默认日期（今天）
    startPopupAction: ''     // 待执行动作：'startSub' 或 'completePrep'
  },

  onLoad: function(options) {
    var stageId = options.stageId || '';
    var subId = options.subId || '';
    var isPrep = options.isPrep === '1';
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type, true);  // 包含自定义子阶段

    var subStage = null;
    var stageName = '';
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        if (sub.id === subId) {
          subStage = sub;
          stageName = stage.name;
        }
      });
    });

    // 自定义子阶段：加载用户编辑的内容
    var isCustom = subStage && subStage.custom === true;
    var customContent = null;
    if (isCustom) {
      var customSub = stagesData.getCustomSubStage(type, subId);
      if (customSub && customSub.content) {
        customContent = customSub.content;
      }
    }

    // 前期准备阶段（开工准备，各类型的第一个阶段）
    var prepStageId = stages.length > 0 ? stages[0].id : '';
    if (isPrep || stagesData.normalizeStageId(stageId, type) === prepStageId) {
      var prepSubStages = prepData.getSubStagesWithStatus();
      var prepCollapsed = {};
      prepSubStages.forEach(function(sub) {
        prepCollapsed[sub.id] = false; // 默认展开
      });
      this.setData({
        stageId: stageId,
        subId: subId,
        subStage: subStage || { id: 'sub_yf', name: '开工准备', icon: '📋' },
        stageName: '开工准备',
        isPrep: true,
        prepSubStages: prepSubStages,
        prepNextPreparations: prepData.nextPreparations,
        prepCollapsed: prepCollapsed,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 软装清单阶段
    if (subId === 'sub_rz') {
      var sfCategories = this._sfWithCps();
      var sfCollapsed = {};
      sfCategories.forEach(function(cat) {
        sfCollapsed[cat.id] = false; // 默认展开
      });
      var sfProgress = sfData.getProgress();
      this.setData({
        stageId: stageId,
        subId: subId,
        subStage: subStage || { id: 'sub_rz', name: '软装', icon: '🛋️' },
        stageName: stageName,
        isSoftFurnishing: true,
        sfCategories: sfCategories,
        sfCollapsed: sfCollapsed,
        sfProgress: sfProgress,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 施工阶段
    var details;
    if (isCustom && customContent) {
      // 自定义子阶段：使用用户编辑的内容
      details = {
        what_to_do: customContent.what_to_do || [],
        how_to_check: customContent.how_to_check || [],
        next_prepare: customContent.next_prepare || [],
        trade: customContent.trade || subStage.name
      };
    } else if (isCustom) {
      // 自定义子阶段但无内容
      details = { what_to_do: [], how_to_check: [], next_prepare: [], trade: subStage.name };
    } else {
      // 系统子阶段：使用预设详情
      details = subStageDetails[subId] || { what_to_do: [], how_to_check: [], next_prepare: [], trade: '' };
    }

    // 从新模型读取状态
    var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var status = subStageStatus[subId] || 'pending';

    var dayCount = 0;
    if (status === 'in_progress') {
      dayCount = this._calcDayCount();
    }

    this.setData({
      stageId: stageId,
      subId: subId,
      subStage: subStage,
      stageName: stageName,
      details: details,
      status: status,
      dayCount: dayCount,
      isCustom: isCustom
    });

    // 查询该子阶段相关吐槽数量
    this._loadTucaoCount(stageName, subStage ? subStage.name : '');
  },

  onShow: function() {
    // 刷新软装清单花费数据
    if (this.data.isSoftFurnishing) {
      var sfCategories = this._sfWithCps();
      var sfProgress = sfData.getProgress();
      this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
    }
    // 刷新子阶段状态（可能从其他页面回退后状态已变化）
    if (!this.data.isPrep && !this.data.isSoftFurnishing && this.data.subId) {
      var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
      var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
      var status = subStageStatus[this.data.subId] || 'pending';
      var dayCount = status === 'in_progress' ? this._calcDayCount() : 0;
      if (status !== this.data.status) {
        this.setData({ status: status, dayCount: dayCount });
      }
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  _calcDayCount: function() {
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      return Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
    }
    return 1;
  },

  // ===== 子阶段状态操作 =====

  // 开始施工：pending → in_progress
  onStartSubStage: function() {
    var that = this;
    var subName = that.data.subStage.name;
    // 首次开始施工（progress_start_date 未设置）→ 弹窗录入开工日期
    // 已有开工日期 → 简单确认
    if (!wx.getStorageSync('progress_start_date')) {
      that._openStartPopup('startSub');
    } else {
      wx.showModal({
        title: '确认开始',
        content: '确定开始"' + subName + '"施工吗？',
        confirmColor: '#D97706',
        success: function(res) {
          if (res.confirm) {
            that._applyStartSubStage();
          }
        }
      });
    }
  },

  // 打开开工日期录入弹窗
  // action: 'startSub'（开始施工）或 'completePrep'（前期准备标记完成）
  _openStartPopup: function(action) {
    var now = new Date();
    var todayStr = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    this.setData({
      showStartPopup: true,
      startPopupAction: action,
      startPopupDate: todayStr,
      startPopupDefault: todayStr,
      startPopupToday: todayStr
    });
  },

  // 开工日期picker变化
  onStartPopupDateChange: function(e) {
    this.setData({ startPopupDate: e.detail.value });
  },

  // 取消开工日期录入 → 关闭弹窗
  onCancelStartPopup: function() {
    this.setData({ showStartPopup: false, startPopupAction: '' });
  },

  // 阻止冒泡
  stopStartPopup: function() {},

  // 确认开工日期 → 按action分发
  onConfirmStartPopup: function() {
    var that = this;
    var action = that.data.startPopupAction;
    var startDate = that.data.startPopupDate;
    if (action === 'startSub') {
      var subName = that.data.subStage.name;
      wx.showModal({
        title: '确认开始',
        content: '开工日期：' + startDate + '\n确定开始"' + subName + '"施工吗？',
        confirmColor: '#D97706',
        success: function(res) {
          if (res.confirm) {
            wx.setStorageSync('progress_start_date', startDate);
            that.setData({ showStartPopup: false, startPopupAction: '' });
            that._applyStartSubStage();
          }
        }
      });
    } else if (action === 'completePrep') {
      wx.showModal({
        title: '确认完成',
        content: '开工日期：' + startDate + '\n确认开工准备已完成？完成后将进入水电瓦工阶段',
        confirmColor: '#00B894',
        success: function(res) {
          if (res.confirm) {
            wx.setStorageSync('progress_start_date', startDate);
            that.setData({ showStartPopup: false, startPopupAction: '' });
            that._applyCompletePrep();
          }
        }
      });
    }
  },

  // 执行开始施工（更新状态+UI）
  _applyStartSubStage: function() {
    this._updateSubStageStatus('in_progress');
    // 若开始的子阶段不属于前期准备（开工准备阶段），则自动把前期准备的所有 pending 子阶段标记为已完成
    // （开工后前期准备必然完成，避免半路接入用户漏标导致前期准备仍显示"待开始"）
    var _curType = wx.getStorageSync('decoration_type') || 'rough';
    var _curStages = stagesData.getStages(_curType);
    var _prepId = _curStages.length > 0 ? _curStages[0].id : '';
    if (stagesData.normalizeStageId(this.data.stageId, _curType) !== _prepId) {
      this._autoCompletePrepIfPending();
    }
    this.setData({ status: 'in_progress', dayCount: this._calcDayCount() });
    wx.showToast({ title: '已开始', icon: 'success' });
    // 子阶段开始时生成 next_prepare 待办（待办详情页全量展示，in_progress 子阶段也需要）
    // _generateSystemTodos 的 callback 内会调用 _syncLocalCheckToTodos 同步本地勾选
    this._generateSystemTodos();
  },

  // 子阶段完成时自动生成系统待办（next_prepare，语义为"下一步准备建议"）
  _generateSystemTodos: function() {
    var details = this.data.details;
    if (!details) return;
    var nextPrepare = details.next_prepare || [];
    if (nextPrepare.length === 0) return;
    var subStage = this.data.subStage || {};
    var that = this;
    todoStore.generateSystemTodos({
      stage_id: this.data.stageId || '',
      sub_stage_id: this.data.subId || '',
      stage_name: this.data.stageName || '',
      sub_stage_name: subStage.name || '',
      next_prepare: nextPrepare
    }, function(res) {
      if (res && res.ok) {
        console.log('已生成 ' + (res.created || 0) + ' 条系统待办（下一步准备）');
        // 待办生成完成后，将 pending 期间的本地勾选同步到真实 todo，避免用户勾选"丢失"
        that._syncLocalCheckToTodos(nextPrepare);
      }
    });
  },

  // 为指定 stage/sub 生成系统待办（供 _applyCompletePrep 批量调用）
  _generateSystemTodosForSub: function(stage, sub) {
    var details = subStageDetails[sub.id];
    if (!details) return;
    var nextPrepare = details.next_prepare || [];
    if (nextPrepare.length === 0) return;
    var that = this;
    todoStore.generateSystemTodos({
      stage_id: stage.id || '',
      sub_stage_id: sub.id || '',
      stage_name: stage.name || '',
      sub_stage_name: sub.name || '',
      next_prepare: nextPrepare
    }, function(res) {
      if (res && res.ok) {
        console.log('已生成 ' + (res.created || 0) + ' 条系统待办（' + sub.name + ' 下一步准备）');
        // 同步该子阶段 pending 期间的本地勾选到真实 todo
        that._syncLocalCheckToTodosForSub(sub.id, nextPrepare);
      }
    });
  },

  // 为指定 subStageId 同步本地勾选（_generateSystemTodosForSub 用，subId 与当前页面 subId 可能不同）
  _syncLocalCheckToTodosForSub: function(subId, nextPrepare) {
    var checkStatus = wx.getStorageSync('todoCheckStatus') || {};
    var titlesToSync = [];
    nextPrepare.forEach(function(item, idx) {
      var title = (item && typeof item === 'object') ? String(item.text || '').trim() : String(item).trim();
      if (checkStatus[subId + '_next_prepare_' + idx]) titlesToSync.push(title);
    });
    if (titlesToSync.length === 0) return;
    var allTodos = todoStore.getLocalTodos();
    titlesToSync.forEach(function(title) {
      for (var i = 0; i < allTodos.length; i++) {
        var t = allTodos[i];
        if (t.sub_stage_id === subId && t.type === 'system' && t.title === title && t.status !== 'done') {
          todoStore.updateTodo(t.id || t._id, { status: 'done' }, function() {});
          break;
        }
      }
    });
    Object.keys(checkStatus).forEach(function(key) {
      if (key.indexOf(subId + '_') === 0) {
        delete checkStatus[key];
      }
    });
    wx.setStorageSync('todoCheckStatus', checkStatus);
    getApp().pushAllToCloud();
  },

  // 方案C：子阶段转进行中时，把本地勾选状态同步到 todos 集合（仅 next_prepare）
  _syncLocalCheckToTodos: function(nextPrepare) {
    var subId = this.data.subId;
    var checkStatus = wx.getStorageSync('todoCheckStatus') || {};
    var titlesToSync = [];

    nextPrepare.forEach(function(item, idx) {
      if (checkStatus[subId + '_next_prepare_' + idx]) {
        // V1.11：兼容 next_prepare 为对象 {text,type} 或纯字符串
        var title = (item && typeof item === 'object') ? String(item.text || '').trim() : String(item).trim();
        if (title) titlesToSync.push(title);
      }
    });

    if (titlesToSync.length === 0) return;

    // 找到对应的系统待办，标记为 done
    var allTodos = todoStore.getLocalTodos();
    titlesToSync.forEach(function(title) {
      for (var i = 0; i < allTodos.length; i++) {
        var t = allTodos[i];
        if (t.sub_stage_id === subId && t.type === 'system' && t.title === title && t.status !== 'done') {
          todoStore.updateTodo(t.id || t._id, { status: 'done' }, function() {});
          break;
        }
      }
    });

    // 清理本地勾选状态（已同步到 todos 集合）
    Object.keys(checkStatus).forEach(function(key) {
      if (key.indexOf(subId + '_') === 0) {
        delete checkStatus[key];
      }
    });
    wx.setStorageSync('todoCheckStatus', checkStatus);
    // P2-A 修复：推送 globalBusinessData.todoCheckStatus 到云端
    getApp().pushAllToCloud();
  },

  // V1.10 僵尸待办清理：子阶段标记 completed 时，批量 done 该子阶段 pending 系统待办（仅 next_prepare）
  // custom 待办不动；历史 what_to_do 待办不动（保留但不展示）
  // 子阶段回退时，删除该子阶段完成时生成的 next_prepare 系统待办
  // 语义：子阶段都没完成，"下一步准备"待办不该存在
  _deleteSubStageTodos: function() {
    var subId = this.data.subId;
    if (!subId) return;
    var allTodos = todoStore.getLocalTodos();
    var changed = 0;
    allTodos.forEach(function(t) {
      if (t.sub_stage_id === subId && t.type === 'system' && t.category === 'next_prepare') {
        todoStore.deleteTodo(t.id || t._id, function() {});
        changed++;
      }
    });
    if (changed > 0) {
      console.log('[待办清理] 子阶段 ' + subId + ' 回退，删除 ' + changed + ' 条 next_prepare 待办');
    }
  },

  // 完成当前子阶段时，删除同阶段"前面"已完成子阶段的 next_prepare 待办
  // 【已废弃】保留所有 completed 子阶段的 next_prepare 待办，待办详情页全量展示
  // _deletePreviousCompletedSubTodos 方法已移除

  // 自动把前期准备（开工准备阶段）的所有 pending 子阶段标记为已完成
  _autoCompletePrepIfPending: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var subStageUpdatedAt = wx.getStorageSync(prefix + 'subStageUpdatedAt') || {};
    var stages = stagesData.getStages(type);
    var prepId = stages.length > 0 ? stages[0].id : '';
    var changed = false;
    var now = Date.now();
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].id === prepId) {
        var subs = stages[i].sub_stages || [];
        for (var j = 0; j < subs.length; j++) {
          var sid = subs[j].id;
          if (!subStageStatus[sid] || subStageStatus[sid] === 'pending') {
            subStageStatus[sid] = 'completed';
            subStageUpdatedAt[sid] = now;
            changed = true;
          }
        }
        break;
      }
    }
    if (changed) {
      wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
      wx.setStorageSync(prefix + 'subStageUpdatedAt', subStageUpdatedAt);
      getApp().pushAllToCloud();
    }
  },

  // 标记完成：in_progress → completed
  onCompleteSubStage: function() {
    var that = this;
    wx.showModal({
      title: '确认完成',
      content: '确定"' + that.data.subStage.name + '"已完成？',
      confirmColor: '#059669',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('completed');
          that.setData({ status: 'completed' });
          // 系统待办（next_prepare）生成时机：子阶段完成时生成，语义为"下一步准备建议"
          // 保留所有 completed 子阶段的 next_prepare 待办，待办详情页全量展示
          // 不再删除前面已完成子阶段的待办（移除 _deletePreviousCompletedSubTodos）
          that._generateSystemTodos();
          wx.showToast({ title: '已完成', icon: 'success' });
          // 手机号授权引导（A3首次推进进度 / B3持续推进）
          var stageName = that.data.stageName || '';
          phoneAuth.checkAndShow(that, 'a3_progress_first', { stageName: stageName });
          phoneAuth.checkAndShow(that, 'b3_progress', { stageName: stageName });
        }
      }
    });
  },

  // 回退到待开始：completed/in_progress → pending
  onRevertToPending: function() {
    var that = this;
    wx.showModal({
      title: '确认回退',
      content: '确定将"' + that.data.subStage.name + '"回退到待开始状态？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('pending');
          that.setData({ status: 'pending', dayCount: 0 });
          // 子阶段回退时，删除该子阶段完成时生成的 next_prepare 系统待办
          // 语义：该子阶段都没完成，"下一步准备"待办不该存在
          that._deleteSubStageTodos();
          wx.showToast({ title: '已回退', icon: 'success' });
        }
      }
    });
  },

  // 取消开始：in_progress → pending
  onCancelSubStage: function() {
    var that = this;
    wx.showModal({
      title: '确认取消',
      content: '确定取消"' + that.data.subStage.name + '"的进行中状态？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('pending');
          that.setData({ status: 'pending', dayCount: 0 });
          // 子阶段开始时不再生成待办，取消开始时也无需处理待办
          wx.showToast({ title: '已取消', icon: 'success' });
        }
      }
    });
  },

  // 更新子阶段状态并持久化（同步云端）
  // V1.14：同时记录 subStageUpdatedAt 时间戳，用于家庭组按最新修改合并
  _updateSubStageStatus: function(newStatus) {
    var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    subStageStatus[this.data.subId] = newStatus;
    wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    // 记录修改时间戳，家庭组合并时按最新修改为准
    var subStageUpdatedAt = wx.getStorageSync(prefix + 'subStageUpdatedAt') || {};
    subStageUpdatedAt[this.data.subId] = Date.now();
    wx.setStorageSync(prefix + 'subStageUpdatedAt', subStageUpdatedAt);
    getApp().pushAllToCloud();
  },

  toggleCollapse: function(e) {
    var key = e.currentTarget.dataset.key;
    var collapsed = this.data.collapsed;
    collapsed[key] = !collapsed[key];
    this.setData({ collapsed: collapsed });
  },

  // 前期准备阶段：折叠面板
  togglePrepCollapse: function(e) {
    var subId = e.currentTarget.dataset.subId;
    var prepCollapsed = this.data.prepCollapsed;
    prepCollapsed[subId] = !prepCollapsed[subId];
    this.setData({ prepCollapsed: prepCollapsed });
  },

  // 前期准备阶段：切换准备事项完成状态
  togglePrepItem: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    prepData.toggleItem(itemId);
    var prepSubStages = prepData.getSubStagesWithStatus();
    this.setData({ prepSubStages: prepSubStages });
  },

  // 软装清单：折叠分类
  toggleSfCollapse: function(e) {
    var catId = e.currentTarget.dataset.catId;
    var sfCollapsed = this.data.sfCollapsed;
    sfCollapsed[catId] = !sfCollapsed[catId];
    this.setData({ sfCollapsed: sfCollapsed });
  },

  // 软装清单：切换勾选状态
  toggleSfItem: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    sfData.toggleItem(itemId);
    var sfCategories = this._sfWithCps();
    var sfProgress = sfData.getProgress();
    this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
  },

  // V1.15：为软装物品挂上联盟比价入口（cpsGoods 来自 shoppingData.getGoodsBySfItemId）
  _sfWithCps: function() {
    var shoppingData = require('../../data/shoppingData.js');
    var sfCategories = sfData.getCategoriesWithSpending();
    for (var i = 0; i < sfCategories.length; i++) {
      var items = sfCategories[i].items;
      for (var j = 0; j < items.length; j++) {
        items[j].cpsGoods = shoppingData.getGoodsBySfItemId(items[j].id) || [];
      }
    }
    return sfCategories;
  },

  // V1.15：软装物品「去比价」— 复制联盟长链，引导京东APP打开
  onSfGoCompare: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    var shoppingData = require('../../data/shoppingData.js');
    var goods = shoppingData.getGoodsBySfItemId(itemId) || [];
    if (!goods.length) return;
    var cat = '';
    var keys = Object.keys(shoppingData.categories);
    for (var i = 0; i < keys.length; i++) {
      if (shoppingData.categories[keys[i]].sf === itemId) { cat = keys[i]; break; }
    }
    wx.navigateTo({ url: '/pages/shopping/detail?cat=' + encodeURIComponent(cat) + '&from=soft' });
  },

  // 软装清单：切换花费明细展开
  toggleSpendingDetail: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    var sfCategories = this.data.sfCategories;
    for (var i = 0; i < sfCategories.length; i++) {
      var items = sfCategories[i].items;
      for (var j = 0; j < items.length; j++) {
        if (items[j].id === itemId) {
          items[j].spendingExpanded = !items[j].spendingExpanded;
          break;
        }
      }
    }
    this.setData({ sfCategories: sfCategories });
  },

  // 软装清单：跳转记账添加页（详细记账入口）
  goToBookkeeping: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    var itemName = e.currentTarget.dataset.itemName || '';
    wx.navigateTo({
      url: '/pages/bookkeeping/add?sfItemId=' + encodeURIComponent(itemId) +
           '&sfItemName=' + encodeURIComponent(itemName)
    });
  },

  // 软装清单：添加自定义项 - 打开弹窗
  onAddSfItem: function(e) {
    var catId = e.currentTarget.dataset.catId;
    this.setData({
      showSfPopup: true,
      sfPopupPriority: 'must',
      sfPopupName: '',
      sfPopupCatId: catId,
      sfPopupCanConfirm: false
    });
  },

  // 软装弹窗：选择优先级
  onSelectSfPriority: function(e) {
    this.setData({ sfPopupPriority: e.currentTarget.dataset.priority });
  },

  // 软装弹窗：输入名称
  onSfPopupInput: function(e) {
    this.setData({
      sfPopupName: e.detail.value,
      sfPopupCanConfirm: !!(e.detail.value || '').trim()
    });
  },

  // 软装弹窗：确认添加
  confirmSfItem: function() {
    var name = (this.data.sfPopupName || '').trim();
    if (!name) return;
    var catId = this.data.sfPopupCatId;
    var priority = this.data.sfPopupPriority || 'must';
    this.closeSfPopup();
    sfData.addCustomItem(catId, name, priority);
    var sfCategories = this._sfWithCps();
    var sfProgress = sfData.getProgress();
    this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
    wx.showToast({ title: '已添加', icon: 'success' });
  },

  // 软装弹窗：关闭
  closeSfPopup: function() {
    this.setData({ showSfPopup: false });
  },

  // 软装清单：删除自定义项
  onRemoveSfItem: function(e) {
    var catId = e.currentTarget.dataset.catId;
    var itemId = e.currentTarget.dataset.itemId;
    var that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定删除这个自定义项吗？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          sfData.removeCustomItem(catId, itemId);
          var sfCategories = sfData.getCategoriesWithSpending();
          var sfProgress = sfData.getProgress();
          that.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  // 前期准备阶段：标记完成
  completePrep: function() {
    var that = this;
    // 首次标记前期准备完成（progress_start_date 未设置）→ 弹窗录入开工日期
    // 已有开工日期 → 简单确认
    if (!wx.getStorageSync('progress_start_date')) {
      that._openStartPopup('completePrep');
    } else {
      wx.showModal({
        title: '确认完成',
        content: '确认开工准备已完成？完成后将进入水电瓦工阶段',
        confirmColor: '#00B894',
        success: function(res) {
          if (res.confirm) {
            that._applyCompletePrep();
          }
        }
      });
    }
  },

  // 执行前期准备标记完成
  _applyCompletePrep: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var subStageUpdatedAt = wx.getStorageSync(prefix + 'subStageUpdatedAt') || {};
    var now = Date.now();
    // 将前期准备阶段（开工准备阶段）的所有子阶段标记为已完成
    var stages = stagesData.getStages(type);
    var prepId = stages.length > 0 ? stages[0].id : '';
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].id === prepId) {
        for (var j = 0; j < stages[i].sub_stages.length; j++) {
          var sub = stages[i].sub_stages[j];
          subStageStatus[sub.id] = 'completed';
          subStageUpdatedAt[sub.id] = now;
          // 子阶段完成时生成 next_prepare 系统待办（语义：下一步准备建议）
          this._generateSystemTodosForSub(stages[i], sub);
        }
        break;
      }
    }
    wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    wx.setStorageSync(prefix + 'subStageUpdatedAt', subStageUpdatedAt);
    // 清理旧模型残留数据
    wx.removeStorageSync('currentStageIndex');
    wx.removeStorageSync('currentSubIndex');
    getApp().pushAllToCloud();
    wx.switchTab({
      url: '/pages/progress/index'
    });
  },

  goToReference: function() {
    var trade = this.data.details.trade || '';
    var tradesA = ['水电', '防水', '瓦工'];
    var pkg = tradesA.indexOf(trade) >= 0 ? 'packageRefA' : 'packageRefB';
    wx.navigateTo({ url: '/' + pkg + '/pages/reference/index?trade=' + trade });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index?subId=' + this.data.subId });
  },

  // V2.0 L-03：晒晒这一阶段（跳转案例发布表单，自动带出阶段信息）
  goToPublishCase: function() {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var stageName = this.data.stageName || '';
    var subStage = this.data.subStage || {};
    var subName = this.data.isCustom ? '' : (subStage.name || '');
    var renovationType = wx.getStorageSync('decoration_type') || 'rough';
    var params = [
      'from=progress',
      'stageId=' + encodeURIComponent(this.data.stageId || ''),
      'stageName=' + encodeURIComponent(stageName),
      'subStageId=' + encodeURIComponent(this.data.subId || ''),
      'subStageName=' + encodeURIComponent(subName),
      'renovationType=' + encodeURIComponent(renovationType)
    ];
    wx.navigateTo({ url: '/pages/square/case-publish?' + params.join('&') });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  goToChecklist: function() {
    var trade = this.data.details ? this.data.details.trade : null;
    var app = getApp();
    app.globalData.targetChecklistTrade = trade;
    wx.switchTab({ url: '/pages/checklist/checklist' });
  },

  // 跳转记账（带入当前子阶段信息）
  goToBookkeepingForSub: function() {
    var stageName = this.data.stageName || '';
    var subName = this.data.subStage ? this.data.subStage.name : '';
    // 自定义子阶段在记账中统归"其他"分类，仅保留阶段
    var category = this.data.isCustom ? '其他' : subName;
    var note = subName;
    var url = '/pages/bookkeeping/add?stage=' + encodeURIComponent(stageName) +
              '&category=' + encodeURIComponent(category) +
              '&note=' + encodeURIComponent(note);
    wx.navigateTo({ url: url });
  },

  // 跳转吐槽（通过全局变量传递筛选条件，优先传 stage_id+sub_stage_id 全局唯一）
  // tucaoEnabled=false 时显示友好提示，=true 时恢复跳转
  goToTucaoForSub: function() {
    var app = getApp();
    if (app.globalData.tucaoEnabled) {
      var stageName = this.data.stageName || '';
      var subStage = this.data.subStage || {};
      var subName = this.data.isCustom ? '' : (subStage.name || '');
      // 同步传 stage_id + sub_stage_id（全局唯一），tucao/index.js 优先按 id 匹配
      app.globalData.tucaoFilter = {
        stage_id: this.data.stageId || '',
        stage: stageName,
        sub_stage_id: this.data.isCustom ? '' : (subStage.id || ''),
        subStage: subName
      };
      wx.navigateTo({ url: '/pages/tucao/index' });
    } else {
      app.showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区，完成后会重新开放，敬请期待后续版本~'
      );
    }
  },

  // 查询该子阶段相关吐槽数量
  _loadTucaoCount: function(stageName, subName) {
    if (!stageName || !subName) return;
    var app = getApp();
    if (!wx.cloud || app.globalData.cloudAvailable === false) return;
    var that = this;
    try {
      var db = wx.cloud.database();
      var _ = db.command;
      // 兼容新旧数据：subStage 字段匹配 或 旧数据 stage 字段存子阶段名
      db.collection('tucao_posts').where(_.and([
        { status: 'normal' },
        _.or([
          { subStage: subName },
          { stage: subName }
        ])
      ])).count().then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.total !== undefined) {
          // 注意：这里用当前页面对象设置数据
          var pages = getCurrentPages();
          var cur = pages[pages.length - 1];
          if (cur && cur.setData) {
            cur.setData({ tucaoCount: res.total });
          }
        }
      }).catch(function(err) {
        console.log('查询吐槽数量失败', err);
      });
    } catch (e) {
      console.log('云数据库查询异常', e);
    }
  },

  // ===== 自定义子阶段：编辑内容 =====

  // 打开内容编辑弹窗
  openContentEditor: function() {
    var d = this.data.details || {};
    // V1.11：next_prepare 兼容对象 {text,type} 与纯字符串，编辑时只取文本
    var prepTexts = (d.next_prepare || []).map(function(item) {
      return (item && typeof item === 'object') ? (item.text || '') : item;
    });
    this.setData({
      showContentEditor: true,
      editWhatToDo: (d.what_to_do || []).join('\n'),
      editHowToCheck: (d.how_to_check || []).join('\n'),
      editNextPrepare: prepTexts.join('\n'),
      editTrade: d.trade || (this.data.subStage ? this.data.subStage.name : '')
    });
  },

  // 关闭内容编辑弹窗
  closeContentEditor: function() {
    this.setData({ showContentEditor: false });
  },

  // 输入回调
  onEditWhatToDo: function(e) { this.setData({ editWhatToDo: e.detail.value }); },
  onEditHowToCheck: function(e) { this.setData({ editHowToCheck: e.detail.value }); },
  onEditNextPrepare: function(e) { this.setData({ editNextPrepare: e.detail.value }); },
  onEditTrade: function(e) { this.setData({ editTrade: e.detail.value }); },

  // 保存编辑内容
  saveContent: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var parseLines = function(text) {
      return text.split('\n').map(function(l) { return l.trim(); }).filter(function(l) { return l.length > 0; });
    };
    var content = {
      what_to_do: parseLines(this.data.editWhatToDo),
      how_to_check: parseLines(this.data.editHowToCheck),
      next_prepare: parseLines(this.data.editNextPrepare),
      trade: this.data.editTrade.trim() || (this.data.subStage ? this.data.subStage.name : '')
    };
    stagesData.updateCustomSubStage(type, this.data.subId, { content: content });
    if (typeof getApp().pushAllToCloud === 'function') {
      getApp().pushAllToCloud();
    }
    this.setData({
      showContentEditor: false,
      details: {
        what_to_do: content.what_to_do,
        how_to_check: content.how_to_check,
        next_prepare: content.next_prepare,
        trade: content.trade
      }
    });
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  // 编辑子阶段基本信息（跳转 add-sub 页面）
  editSubInfo: function() {
    wx.navigateTo({
      url: '/pages/progress/add-sub?id=' + this.data.subId + '&stageId=' + this.data.stageId
    });
  },

  // 删除自定义子阶段
  deleteCustomSub: function() {
    var that = this;
    wx.showModal({
      title: '删除子阶段',
      content: '确定删除"' + (that.data.subStage ? that.data.subStage.name : '') + '"？相关进度数据将一并清除。',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          var type = wx.getStorageSync('decoration_type') || 'rough';
          stagesData.deleteCustomSubStage(type, that.data.subId);
          if (typeof getApp().pushAllToCloud === 'function') {
            getApp().pushAllToCloud();
          }
          wx.showToast({ title: '已删除', icon: 'success' });
          setTimeout(function() {
            wx.navigateBack();
          }, 800);
        }
      }
    });
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修进度，一起装个家',
      path: '/pages/progress/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修进度，一起装个家',
      query: ''
    };
  }
});
