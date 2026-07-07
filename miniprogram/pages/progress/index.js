var stagesData = require('../../data/stages.js');
var todoStore = require('../../data/todoStore.js');
var subStageDetails = require('../../data/subStageDetails.js');

Page({
  data: {
    decorationType: '',
    typeName: '',
    // 新数据模型：每个子阶段独立状态
    subStageStatus: {},
    // 展示用
    timelineStages: [],
    // 状态统计
    progressPercent: 0,
    progressNodes: [],
    totalSubCount: 0,
    completedSubCount: 0,
    inProgressSubCount: 0,
    currentDay: 1,
    // 是否已开工（用于显示统计行标签）
    hasStarted: false,
    // 开工日期与今天（用于统计行点击编辑）
    startDate: '',
    todayStr: '',
    // 阶段展开状态：{ stageId: true/false }
    expandedStages: {},
    // V1.10 计划中：进行中子阶段卡片（进度页最多展示2个）
    inProgressSubStages: [],
    inProgressTotal: 0,
    // V1.10 业主行动清单：轻量入口（最紧迫3条 pending）
    todoMiniList: [],
    todoDoneCount: 0,
    todoTotalCount: 0,
    // V1.10 今日已完成（基于 completed_at >= 今天0点）
    todayDoneCount: 0,
    todayDoneVisible: false,
    todayDoneList: []
  },

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type');
    if (!type) {
      // 延迟重定向，避免在页面创建过程中同步发起路由导致 adapter page not exists 错误
      setTimeout(function() {
        wx.redirectTo({ url: '/pages/type-select/index' });
      }, 0);
      return;
    }
    this.initProgress(type);
  },

  onShow: function() {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    var type = wx.getStorageSync('decoration_type');
    if (type) {
      this.initProgress(type);
    }
    // V1.10 加载待办清单轻量入口（本地立即显示，云端异步刷新）
    this.loadTodoMini();
    var that = this;
    // 清理上一次未执行的延时，避免页面切换后回调到已销毁的 webview
    if (this._cloudLoadTimer) {
      clearTimeout(this._cloudLoadTimer);
    }
    this._cloudLoadTimer = setTimeout(function() {
      that._cloudLoadTimer = null;
      if (!that._isUnloaded) {
        that.loadCloudProgress();
        that.loadTodoMini();
      }
    }, 1000);
    // V1.10 为已进行中但尚未生成系统待办的子阶段补生成（迁移历史数据）
    this._backfillSystemTodos();

    // 修复清除缓存后进度丢失问题：
    // 若本地 subStageStatus 为空，主动从 user_data 集合拉取云端数据
    // （pullCloudData 异步执行，可能在页面渲染后才完成，这里补一次主动拉取）
    this.ensureCloudDataLoaded();
  },

  // 主动从云端 user_data 集合拉取数据，用于清除缓存后恢复进度
  // P1-B 修复：本地有数据时也需定期拉取云端最新（超过 30 分钟强制刷新）
  ensureCloudDataLoaded: function() {
    var that = this;
    var type = wx.getStorageSync('decoration_type');
    if (!type) return;
    var prefix = (type || 'rough') + '_';
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;

    // P1-B: 本地有数据时检查上次同步时间，超过 30 分钟强制拉取
    if (localHasNewModel) {
      var lastSync = wx.getStorageSync('_last_cloud_sync') || 0;
      var elapsed = Date.now() - lastSync;
      if (elapsed < 30 * 60 * 1000) return; // 30 分钟内已同步，跳过
      console.log('[ensureCloudDataLoaded] 距上次同步超 30 分钟，强制拉取云端最新');
    }

    var app = getApp();
    var openid = app.globalData.openid;

    // login 尚未完成：注册一次性回调，login 完成后再拉取
    if (!openid) {
      console.log('[ensureCloudDataLoaded] 等待 login 完成后再拉取云端数据');
      app.addLoginCallback(function() {
        if (that._isUnloaded) return;
        // loginCallback 触发时 pullCloudData 已经开始执行，这里延迟 800ms 再兜底拉取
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
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    // 再次检查本地是否已有数据（可能在等待 login 期间 pullCloudData 已写入）
    var localStatus = wx.getStorageSync(prefix + 'subStageStatus');
    var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;
    if (localHasNewModel) {
      that.initProgress(type);
      return;
    }

    console.log('[doPullCloudData] 本地无进度数据，主动从云端拉取');
    // 方案R：进度页只需要 progress 数据，只调 pullProgress（避免 pullAll 聚合超限）
    app.callCloudFunction('sync', { action: 'pullProgress' }).then(function(res) {
      if (that._isUnloaded) return;
      if (res && res.code === 0 && res.data) {
        // 构造兼容的 cloudDoc 格式（progress 数据 + 空的 budget/misc）
        var cloudDoc = {
          globalData: res.data.globalData || {},
          typeData: res.data.typeData || {},
          globalBusinessData: {}
        };
        app.applyCloudDataToLocal(cloudDoc);
        var newType = wx.getStorageSync('decoration_type') || type;
        that.initProgress(newType);
        console.log('[doPullCloudData] 云端数据已加载，重新渲染进度');
      }
    }).catch(function(err) {
      console.log('[doPullCloudData] 拉取失败', err);
    });
  },

  // 历史数据迁移：为每个阶段的"最后一个 completed 子阶段"补生成系统待办（next_prepare）
  // 规则：每阶段只取最后一个 completed 子阶段（前面的已被后续子阶段消化）
  // 按 category 检查 next_prepare 是否缺失，缺则补，generate 内部按 title 去重，幂等安全
  _backfillSystemTodos: function() {
    var subStageStatus = this.data.subStageStatus;
    if (!subStageStatus) return;
    var stages = stagesData.getStages(this.data.decorationType || 'rough');

    // 每阶段只取最后一个 completed 子阶段
    var toBackfill = [];
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      var subs = stage.sub_stages || [];
      var lastCompletedSub = null;
      for (var k = subs.length - 1; k >= 0; k--) {
        if ((subStageStatus[subs[k].id] || 'pending') === 'completed') {
          lastCompletedSub = subs[k];
          break;
        }
      }
      if (!lastCompletedSub) continue;
      var details = subStageDetails[lastCompletedSub.id];
      if (details && details.next_prepare && details.next_prepare.length > 0) {
        toBackfill.push({
          stage_id: stage.id,
          stage_name: stage.name,
          sub_id: lastCompletedSub.id,
          sub_name: lastCompletedSub.name,
          details: details
        });
      }
    }

    if (toBackfill.length === 0) return;

    // 检查本地待办，按 (sub_stage_id + category) 维度找出缺失项
    var localTodos = todoStore.getLocalTodos();
    var existingMap = {};  // key: subId + '|' + category
    localTodos.forEach(function(t) {
      if (t.type === 'system' && t.sub_stage_id && t.category) {
        existingMap[t.sub_stage_id + '|' + t.category] = true;
      }
    });

    var that = this;
    var tasks = [];  // 待生成的子任务
    toBackfill.forEach(function(item) {
      var hasNextPrepare = existingMap[item.sub_id + '|next_prepare'];
      if (!hasNextPrepare) {
        tasks.push({ item: item });
      }
    });

    if (tasks.length === 0) return;

    var pending = tasks.length;
    tasks.forEach(function(task) {
      var item = task.item;
      // 只生成 next_prepare，generate 会按 title 去重，已有的不会重复生成
      todoStore.generateSystemTodos({
        stage_id: item.stage_id,
        sub_stage_id: item.sub_id,
        stage_name: item.stage_name,
        sub_stage_name: item.sub_name,
        next_prepare: item.details.next_prepare
      }, function(res) {
        pending--;
        if (pending <= 0 && !that._isUnloaded) {
          that.loadTodoMini();
        }
      });
    });
  },

  onUnload: function() {
    this._isUnloaded = true;
    if (this._cloudLoadTimer) {
      clearTimeout(this._cloudLoadTimer);
      this._cloudLoadTimer = null;
    }
  },

  /**
   * 获取存储key前缀（按装修类型隔离）
   */
  _getPrefix: function(type) {
    return (type || wx.getStorageSync('decoration_type') || 'rough') + '_';
  },

  /**
   * 数据迁移：旧模型(single pointer) → 新模型(subStageStatus map)
   */
  _migrateIfNeeded: function(type, stages) {
    var prefix = this._getPrefix(type);
    var existingStatus = wx.getStorageSync(prefix + 'subStageStatus');

    if (existingStatus && typeof existingStatus === 'object' && Object.keys(existingStatus).length > 0) {
      // 已有新模型数据，直接返回
      return existingStatus;
    }

    // 旧模型数据
    var oldStageIdx = wx.getStorageSync('currentStageIndex');
    var oldSubIdx = wx.getStorageSync('currentSubIndex');
    var oldCompletedSubs = wx.getStorageSync(prefix + 'completedSubs') || [];

    if (oldStageIdx === undefined || oldStageIdx === null || oldStageIdx === '') {
      // 没有任何进度数据，返回空 map（新用户）
      return {};
    }

    // 构建新模型
    var statusMap = {};
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      for (var subi = 0; subi < stage.sub_stages.length; subi++) {
        var subId = stage.sub_stages[subi].id;
        if (si < oldStageIdx) {
          statusMap[subId] = 'completed';
        } else if (si === oldStageIdx) {
          if (subi < oldSubIdx) {
            statusMap[subId] = 'completed';
          } else if (subi === oldSubIdx) {
            statusMap[subId] = 'in_progress';
          } else {
            statusMap[subId] = 'pending';
          }
        } else {
          // 如果在旧completedSubs中，标记为completed
          if (oldCompletedSubs.indexOf(subId) !== -1) {
            statusMap[subId] = 'completed';
          } else {
            statusMap[subId] = 'pending';
          }
        }
      }
    }

    // 保存新模型
    wx.setStorageSync(prefix + 'subStageStatus', statusMap);
    getApp().pushAllToCloud();
    return statusMap;
  },

  initProgress: function(type) {
    var stages = stagesData.getStages(type, true);  // 包含自定义子阶段
    var typeItem = stagesData.types.find(function(t) { return t.id === type; });

    // 迁移或加载状态数据
    var subStageStatus = this._migrateIfNeeded(type, stages);

    // V1.9 方案C：统一时间线视图，不再区分前期准备独立页
    // 是否已开工：任何子阶段已开始（in_progress 或 completed）即视为已开工
    var hasStarted = false;
    var allSubIds = [];
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        allSubIds.push(sub.id);
        if (subStageStatus[sub.id] === 'in_progress' || subStageStatus[sub.id] === 'completed') {
          hasStarted = true;
        }
      });
    });

    // 计算统计数据
    var totalSubCount = 0;
    var completedSubCount = 0;
    var inProgressSubCount = 0;
    allSubIds.forEach(function(id) {
      totalSubCount++;
      if (subStageStatus[id] === 'completed') completedSubCount++;
      if (subStageStatus[id] === 'in_progress') inProgressSubCount++;
    });
    var progressPercent = totalSubCount > 0 ? Math.round(completedSubCount / totalSubCount * 100) : 0;

    // 构建进度条阶段节点数据（用于条形进度条上的阶段标记）
    var progressNodes = [];
    var accumulatedSubs = 0;
    for (var si = 0; si < stages.length; si++) {
      var stageSubCount = stages[si].sub_stages.length;
      var nodePosition = totalSubCount > 0 ? Math.round(accumulatedSubs / totalSubCount * 100) : 0;
      // 判断节点状态：done=已完成、current=进行中、pending=待开始
      var nodeStatus = 'pending';
      var stageHasCompleted = false;
      var stageHasInProgress = false;
      var stageAllCompleted = stageSubCount > 0;
      for (var sj = 0; sj < stages[si].sub_stages.length; sj++) {
        var ss = subStageStatus[stages[si].sub_stages[sj].id] || 'pending';
        if (ss === 'completed') stageHasCompleted = true;
        else stageAllCompleted = false;
        if (ss === 'in_progress') stageHasInProgress = true;
      }
      if (stageAllCompleted && stageSubCount > 0) nodeStatus = 'done';
      else if (stageHasInProgress || stageHasCompleted) nodeStatus = 'current';
      progressNodes.push({
        id: stages[si].id,
        name: stages[si].name,
        position: nodePosition,
        status: nodeStatus
      });
      accumulatedSubs += stageSubCount;
    }

    // 构建时间线展示数据
    var timelineStages = stages.map(function(stage) {
      var stageStatus = 'pending';
      var hasCompleted = false;
      var hasInProgress = false;
      var stageSubs = stage.sub_stages.map(function(sub) {
        var s = subStageStatus[sub.id] || 'pending';
        if (s === 'completed') hasCompleted = true;
        if (s === 'in_progress') hasInProgress = true;
        return {
          id: sub.id,
          name: sub.name,
          icon: sub.icon || '',
          status: s,
          isOptional: sub.isOptional || false,
          isCustom: sub.custom === true
        };
      });

      if (stageSubs.length > 0 && stageSubs.every(function(s) { return s.status === 'completed'; })) {
        stageStatus = 'done';
      } else if (hasInProgress || hasCompleted) {
        stageStatus = 'current';
      } else {
        stageStatus = 'pending';
      }

      return {
        id: stage.id,
        name: stage.name,
        icon: stage.icon || '',
        desc: stage.desc || '',
        status: stageStatus,
        hasInProgress: hasInProgress,
        subStages: stageSubs,
        estimatedDays: stage.estimatedDays || 0
      };
    });

    // 天数计算
    var startDate = wx.getStorageSync('progress_start_date');
    var currentDay = 1;
    if (startDate) {
      var start = new Date(startDate);
      var now = new Date();
      currentDay = Math.max(1, Math.ceil((now - start) / (1000 * 60 * 60 * 24)));
    }
    // 今天日期（YYYY-MM-DD），用于picker的end
    var nowDate = new Date();
    var todayStr = nowDate.getFullYear() + '-' +
      String(nowDate.getMonth() + 1).padStart(2, '0') + '-' +
      String(nowDate.getDate()).padStart(2, '0');

    // 智能默认展开：含 in_progress 子阶段的阶段展开，其他收起；仅首次初始化时设置
    var expandedStages = this.data.expandedStages || {};
    if (Object.keys(expandedStages).length === 0) {
      timelineStages.forEach(function(stage) {
        expandedStages[stage.id] = stage.hasInProgress;
      });
    }

    // V1.10 计划中：构建进行中子阶段卡片数据
    var inProgressSubStages = this._buildInProgressSubStages(stages, subStageStatus);

    this.setData({
      decorationType: type,
      typeName: typeItem ? typeItem.name : '',
      subStageStatus: subStageStatus,
      timelineStages: timelineStages,
      progressPercent: progressPercent,
      progressNodes: progressNodes,
      totalSubCount: totalSubCount,
      completedSubCount: completedSubCount,
      inProgressSubCount: inProgressSubCount,
      currentDay: currentDay,
      hasStarted: hasStarted,
      startDate: startDate || '',
      todayStr: todayStr,
      expandedStages: expandedStages,
      inProgressSubStages: inProgressSubStages,
      inProgressTotal: this._inProgressTotal || 0
    });
  },

  // V1.10 构建"计划中"进行中子阶段卡片
  // V1.10 修订：移除 percent/进度环（待办无进度语义，子阶段进度由时间线表达）
  // 改为 36×36 图标方块；施工状态不显示百分比
  // 进度页最多展示2个，其余通过"查看全部"进入二级页查看
  _buildInProgressSubStages: function(stages, subStageStatus) {
    var cards = [];
    var allInProgress = [];   // 所有进行中子阶段（不截断，用于统计总数）
    for (var si = 0; si < stages.length; si++) {
      var stage = stages[si];
      var subs = stage.sub_stages || [];
      var stageTotal = subs.length;
      for (var sj = 0; sj < subs.length; sj++) {
        var sub = subs[sj];
        if (subStageStatus[sub.id] === 'in_progress') {
          var card = {
            key: stage.id + '_' + sub.id,
            stageId: stage.id,
            subId: sub.id,
            stageName: stage.name,
            subName: sub.name,
            icon: sub.icon || stage.icon || '🔨',
            index: sj + 1,
            total: stageTotal
          };
          allInProgress.push(card);
          if (cards.length < 2) cards.push(card);  // 进度页只展示前2个
        }
      }
    }
    // 记录总数供"查看全部"使用
    this._inProgressTotal = allInProgress.length;
    return cards;
  },

  loadCloudProgress: function() {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction('progress', { action: 'getProgress', openid: openid }).then(function(res) {
      if (self._isUnloaded) return;
      if (res && res.code === 200 && res.data) {
        var progress = res.data;
        // 保护：本地已有新模型数据时，不使用云端数据覆盖
        var localStatus = wx.getStorageSync(self._getPrefix() + 'subStageStatus');
        var localHasNewModel = localStatus && typeof localStatus === 'object' && Object.keys(localStatus).length > 0;

        if (progress.subStageStatus && Object.keys(progress.subStageStatus).length > 0) {
          // 云端有新模型数据
          if (!localHasNewModel) {
            // 本地没有新模型数据，使用云端数据（新设备场景）
            var prefix = self._getPrefix();
            wx.setStorageSync(prefix + 'subStageStatus', progress.subStageStatus);
            self.initProgress(self.data.decorationType);
          }
          // 本地已有新模型数据，不覆盖
        } else if (progress.currentStageIndex !== undefined) {
          // 云端只有旧模型数据
          if (!localHasNewModel) {
            wx.setStorageSync('currentStageIndex', progress.currentStageIndex);
            wx.setStorageSync('currentSubIndex', progress.currentSubIndex || 0);
            self.initProgress(self.data.decorationType);
          }
          // 本地已有新模型数据，不覆盖
        }
      }
    }).catch(function(err) {
      console.log('云函数progress暂不可用，使用本地数据', err);
    });
  },

  // 点击子阶段 → 跳转详情
  goToDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  // 点击阶段头部 → 切换展开/收起
  toggleStageExpand: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var expandedStages = this.data.expandedStages || {};
    expandedStages[stageId] = !expandedStages[stageId];
    this.setData({ expandedStages: expandedStages });
  },

  // 点击统计行天数 → 修改开工日期
  onEditStartDate: function(e) {
    var newDate = e.detail.value;
    var oldDate = wx.getStorageSync('progress_start_date');
    if (newDate === oldDate) return;  // 未变化
    wx.setStorageSync('progress_start_date', newDate);
    getApp().pushAllToCloud();
    this.initProgress(this.data.decorationType);
    wx.showToast({ title: '开工日期已更新', icon: 'success' });
  },

  // 点击阶段标题 → 跳转该阶段第一个子阶段
  goToStageDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index' });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  changeType: function() {
    wx.navigateTo({ url: '/pages/type-select/index' });
  },

  // 添加自定义子阶段
  goToAddSub: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    wx.navigateTo({ url: '/pages/progress/add-sub?stageId=' + stageId });
  },

  // ============ V1.10 业主行动清单 ============

  // 加载待办轻量入口（最紧迫3条 pending）+ 统计 + 今日完成数
  // 修订：mini 只显示业主行动（next_prepare + custom），明确白名单（what_to_do 历史数据静默保留但不展示）
  // 排序规则（完整排序）：置顶 > 已逾期 > 截止临近(≤2天) > 有deadline按日期升序 > 系统生成(next_prepare) > 自定义(custom) > 无deadline按创建时间倒序
  // 今日已完成：基于 completed_at >= 今天0点统计，header 显示"今日+X"可点击查看
  // 过滤规则：next_prepare 系统待办只在子阶段 completed 时才生成与显示（语义：下一步准备建议）
  //   - 子阶段 in_progress/pending 的 next_prepare 待办视为历史脏数据，不显示
  loadTodoMini: function() {
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      // 获取子阶段状态，用于过滤 next_prepare 待办的显示条件
      var type = wx.getStorageSync('decoration_type') || 'rough';
      var subStageStatus = wx.getStorageSync(type + '_subStageStatus') || {};
      // 计算每个大阶段的"最后一个 completed 子阶段 id"
      // 规则：next_prepare 只显示最后一个 completed 子阶段的（前面的已被后续子阶段消化）
      var stages = stagesData.getStages(type);
      var lastCompletedSubByStage = {};  // stage_id -> last_completed_sub_id
      stages.forEach(function(stage) {
        var subs = stage.sub_stages || [];
        for (var k = subs.length - 1; k >= 0; k--) {
          if ((subStageStatus[subs[k].id] || 'pending') === 'completed') {
            lastCompletedSubByStage[stage.id] = subs[k].id;
            break;
          }
        }
      });
      // mini 只显示业主要做的：next_prepare + custom（白名单），不含 what_to_do（师傅施工）
      // next_prepare 系统待办：仅当所属子阶段是其所在阶段的"最后一个 completed 子阶段"时才显示
      var ownerTodos = list.filter(function(t) {
        if (t.category !== 'next_prepare' && t.category !== 'custom') return false;
        if (t.category === 'next_prepare' && t.sub_stage_id) {
          // 找到该子阶段所属的 stage_id
          var stageId = t.stage_id;
          if (!stageId) {
            // 历史数据无 stage_id，回退到"子阶段 completed 即显示"
            return subStageStatus[t.sub_stage_id] === 'completed';
          }
          // 仅当所属子阶段是其阶段的最后一个 completed 子阶段时才显示
          return lastCompletedSubByStage[stageId] === t.sub_stage_id;
        }
        return true;
      });
      var ownerDone = 0;
      ownerTodos.forEach(function(t) { if (t.status === 'done') ownerDone++; });
      var pending = ownerTodos.filter(function(t) { return t.status !== 'done'; });
      // 完整排序后取前3条
      var sorted = that._sortTodosByUrgency(pending);
      var mini = sorted.slice(0, 3).map(function(t) {
        return {
          id: t.id || t._id,
          title: t.title,
          type: t.type || 'custom',
          category: t.category || 'custom',
          status: t.status,
          subStageName: t.sub_stage_name || '',
          deadlineText: that._formatDeadline(t.deadline),
          urgent: that._isUrgent(t.deadline)
        };
      });
      // 今日已完成统计：completed_at >= 今天0点
      var todayStart = that._getTodayStart();
      var todayDone = ownerTodos.filter(function(t) {
        return t.status === 'done' && t.completed_at && t.completed_at >= todayStart;
      });
      // 如果今日完成弹窗已打开，同步刷新列表
      if (that.data.todayDoneVisible) {
        that.setData({
          todoMiniList: mini,
          todoDoneCount: ownerDone,
          todoTotalCount: ownerTodos.length,
          todayDoneCount: todayDone.length,
          todayDoneList: todayDone.map(function(t) { return that._enrichTodayDone(t); })
        });
      } else {
        that.setData({
          todoMiniList: mini,
          todoDoneCount: ownerDone,
          todoTotalCount: ownerTodos.length,
          todayDoneCount: todayDone.length
        });
      }
    });
  },

  // 获取今天0点时间戳
  _getTodayStart: function() {
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    return now.getTime();
  },

  // 今日完成项展示字段补充
  _enrichTodayDone: function(t) {
    return {
      id: t.id || t._id,
      title: t.title,
      category: t.category || 'custom',
      subStageName: t.sub_stage_name || '',
      completedText: this._formatCompletedTime(t.completed_at)
    };
  },

  // 完成时间文案：刚刚(5分钟内) / 今天 HH:mm
  _formatCompletedTime: function(ts) {
    if (!ts) return '';
    var now = Date.now();
    var diff = now - ts;
    if (diff < 5 * 60 * 1000) return '刚刚';
    var d = new Date(ts);
    var hh = d.getHours().toString().padStart(2, '0');
    var mm = d.getMinutes().toString().padStart(2, '0');
    return '今天 ' + hh + ':' + mm;
  },

  // 点击 header "今日+X" → 弹出底部 sheet 显示今日完成项
  onShowTodayDone: function() {
    if (this.data.todayDoneCount === 0) return;
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      var todayStart = that._getTodayStart();
      var todayDone = list.filter(function(t) {
        return (t.category === 'next_prepare' || t.category === 'custom')
          && t.status === 'done' && t.completed_at && t.completed_at >= todayStart;
      });
      // 按完成时间倒序（最近完成排最前）
      todayDone.sort(function(a, b) { return (b.completed_at || 0) - (a.completed_at || 0); });
      that.setData({
        todayDoneVisible: true,
        todayDoneList: todayDone.map(function(t) { return that._enrichTodayDone(t); })
      });
    });
  },

  // 关闭今日完成弹窗
  onCloseTodayDone: function() {
    this.setData({ todayDoneVisible: false });
  },

  // 点击今日完成项的"恢复为待办" → 回退到 pending，completed_at 清零
  // 乐观更新：本地立即从今日完成列表移除 + 计数-1 + 刷新mini（可能重新出现）
  onRevertTodayDone: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    var that = this;
    // 本地立即移除该项 + 计数-1
    var newList = this.data.todayDoneList.filter(function(t) { return t.id !== id; });
    var newCount = Math.max(0, this.data.todayDoneCount - 1);
    this.setData({
      todayDoneList: newList,
      todayDoneCount: newCount
    });
    // 若今日完成已清空，自动关闭弹窗
    if (newCount === 0) {
      this.setData({ todayDoneVisible: false });
    }
    wx.showToast({ title: '已恢复为待办', icon: 'none', duration: 800 });
    // 云端异步更新 status=pending（todoStore 会自动清零 completed_at）
    todoStore.updateTodo(id, { status: 'pending' }, function() {
      if (!that._isUnloaded) that.loadTodoMini();
    });
  },

  // 待办紧迫度排序：置顶 > 已逾期 > 截止临近 > 有deadline升序 > 系统生成 > 自定义 > 无deadline按创建时间倒序
  _sortTodosByUrgency: function(arr) {
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    function deadlineDiffDays(t) {
      if (!t.deadline) return null;
      var d = new Date(t.deadline);
      d.setHours(0, 0, 0, 0);
      return Math.round((d - now) / 86400000);
    }
    function rank(t) {
      var diff = deadlineDiffDays(t);
      if (t.priority === 1) return 0;                 // 置顶
      if (diff !== null && diff < 0) return 1;        // 已逾期
      if (diff !== null && diff <= 2) return 2;       // 截止临近(今天/明天/后天)
      if (diff !== null) return 3;                    // 有deadline(未来)
      if (t.category === 'next_prepare') return 4;    // 系统生成
      if (t.category === 'custom') return 5;          // 自定义
      return 6;
    }
    var sorted = arr.slice().sort(function(a, b) {
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      // 同档内部排序
      var da = deadlineDiffDays(a), db = deadlineDiffDays(b);
      // 有 deadline 的按日期升序（负数已逾期排最前）
      if (da !== null && db !== null) return da - db;
      if (da !== null) return -1;
      if (db !== null) return 1;
      // 无 deadline 的按 created_at 倒序（新的在前）
      return (b.created_at || 0) - (a.created_at || 0);
    });
    return sorted;
  },

  // 截止日期文案：今天/明天/后天/X天后/M-D，无则空
  _formatDeadline: function(deadline) {
    if (!deadline) return '';
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    var d = new Date(deadline);
    d.setHours(0, 0, 0, 0);
    var diffDays = Math.round((d - now) / 86400000);
    if (diffDays < 0) return '已逾期';
    if (diffDays === 0) return '今天';
    if (diffDays === 1) return '明天';
    if (diffDays === 2) return '后天';
    if (diffDays <= 7) return diffDays + '天后';
    return (d.getMonth() + 1) + '/' + d.getDate();
  },

  _isUrgent: function(deadline) {
    if (!deadline) return false;
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    var d = new Date(deadline);
    d.setHours(0, 0, 0, 0);
    var diffDays = Math.round((d - now) / 86400000);
    return diffDays <= 2;
  },

  // 点击 mini 待办项 → 切换完成状态（乐观更新）
  // V1.10 修订：不再刷新进度环（进度环已移除），仅刷新 mini 列表
  // V1.10 修订：完成时先显示划线+toast反馈，延迟600ms再刷新让done项消失，避免"点击直接消失"的疑惑
  toggleTodoDone: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    if (!id) return;
    var newStatus = status === 'done' ? 'pending' : 'done';
    var that = this;
    // 乐观更新本地 mini 列表（保留在列表中，显示划线样式）
    var mini = this.data.todoMiniList.map(function(t) {
      if (t.id === id) {
        return Object.assign({}, t, { status: newStatus });
      }
      return t;
    });
    var doneCount = this.data.todoDoneCount + (newStatus === 'done' ? 1 : -1);
    this.setData({ todoMiniList: mini, todoDoneCount: doneCount });
    // 反馈：完成时提示"已完成"，让用户知道是勾选完成而非删除
    if (newStatus === 'done') {
      wx.showToast({ title: '已完成', icon: 'success', duration: 800 });
    }
    // 本地先写入，云端异步同步
    todoStore.updateTodo(id, { status: newStatus }, function() {
      // 完成时延迟刷新，让用户看到划线效果和toast反馈；恢复时立即刷新
      var delay = newStatus === 'done' ? 600 : 0;
      setTimeout(function() {
        if (!that._isUnloaded) that.loadTodoMini();
      }, delay);
    });
  },

  // 跳转全量待办清单页
  goToTodoList: function() {
    wx.navigateTo({ url: '/pages/todo/index' });
  },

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
