var stagesData = require('../../data/stages.js');
var todoStore = require('../../data/todoStore.js');
var subStageDetails = require('../../data/subStageDetails.js');

Page({
  data: {
    // 阶段筛选 tabs（全部 + 各阶段）
    stageFilters: [],
    stageOptions: [],
    currentFilter: 'all',
    // 🛒 我要准备：按阶段分组（next_prepare 按子阶段归类）
    stageGroups: [],
    // 📝 我的待办：按阶段分组（custom 按阶段归类，不按子阶段归类）
    myTodoGroups: [],
    // 阶段折叠状态：{ stageId: true/false }
    collapsedStages: {},
    // 分区折叠状态：{ stageId_prepares: bool, stageId_mytodo: bool }
    collapsedSections: {},
    // 方案C：未开始子阶段待办的本地勾选状态 { 'sub_xxx_next_prepare_0': true }
    // V1.10 修订：checkKey 只保留 next_prepare（移除 what_to_do 虚拟勾选）
    todoCheckStatus: {},
    // 统计（仅业主行动清单：next_prepare + custom）
    totalCount: 0,
    doneCount: 0,
    pendingCount: 0,
    todayDoneCount: 0,
    // 状态 tab：pending=待办，done=已完成
    activeStatusTab: 'pending',
    // V1.13：采购内嵌方案 — autoExpandPurchase 改为自动开启"只看采购"过滤
    autoExpandPurchase: false,
    // "只看采购"过滤态：开启后非 material 项隐藏，满足跨阶段总览采购需求
    onlyPurchase: false,
    // 采购统计（跨阶段汇总，过滤态展示用）
    purchaseTotal: 0,
    purchaseDone: 0,
    // 已完成 tab 的平铺列表（按完成时间倒序，拆分今日/更早）
    doneTodayList: [],
    doneEarlierList: [],
    // 表单
    formVisible: false,
    editingId: '',
    formData: {
      title: '',
      content: '',
      stage_id: '',
      stage_name: '',
      deadlineStr: ''
    }
  },

  onLoad: function(options) {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var filters = [{ id: 'all', name: '全部' }];
    var options2 = [];
    stages.forEach(function(stage) {
      filters.push({ id: stage.id, name: stage.name });
      options2.push({ id: stage.id, name: stage.name });
    });
    this.setData({ stageFilters: filters, stageOptions: options2 });
    // V1.13：从进度页采购入口跳转时，自动开启"只看采购"过滤
    if (options && options.tab === 'purchase') {
      this.setData({ autoExpandPurchase: true, onlyPurchase: true });
    }
  },

  onShow: function() {
    // 方案C：加载未开始子阶段待办的本地勾选状态
    this.setData({ todoCheckStatus: wx.getStorageSync('todoCheckStatus') || {} });
    this.loadTodos();
  },

  loadTodos: function() {
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      that.setData({ allTodos: list });
      that._renderList();
    });
  },

  // 渲染：🛒 我要准备（next_prepare 按子阶段归类）+ 📝 我的待办（custom 按阶段归类）
  // V1.10 修订：移除"计划中总览"区（与进度页重复）、移除"施工进度"区（what_to_do 移出待办）
  //           移除进度环/完成率（待办无进度语义）；custom 独立分区按阶段归类
  _renderList: function() {
    var filter = this.data.currentFilter;
    var all = this.data.allTodos;
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var subStageStatus = wx.getStorageSync(type + '_subStageStatus') || {};

    var that = this;
    // next_prepare 系统待办按 sub_stage_id 分组索引
    var prepIndex = {};
    all.forEach(function(t) {
      if (t.category === 'next_prepare' && t.sub_stage_id) {
        if (!prepIndex[t.sub_stage_id]) prepIndex[t.sub_stage_id] = [];
        prepIndex[t.sub_stage_id].push(t);
      }
    });
    // custom 自定义待办按 stage_id 分组索引
    var customIndex = {};
    all.forEach(function(t) {
      if (t.category === 'custom' && t.type === 'custom') {
        var sid = t.stage_id || '_none';
        if (!customIndex[sid]) customIndex[sid] = [];
        customIndex[sid].push(t);
      }
    });

    // 补充展示字段
    function enrich(t) {
      return Object.assign({}, t, {
        id: t.id || t._id,
        deadlineText: that._formatDeadline(t.deadline),
        urgent: that._isUrgent(t.deadline),
        prepTypeIcon: that._prepTypeIcon(t.prepare_type)
      });
    }
    // 拆分 pending(含置顶) / done 两个数组，各自排序
    // pending 内部：置顶 > 已逾期 > 截止临近 > 有deadline升序 > 无deadline按创建时间倒序
    // done 内部：按 completed_at 倒序（最近完成排最前）
    function splitTodos(arr) {
      var now = new Date();
      now.setHours(0, 0, 0, 0);
      function deadlineDiffDays(t) {
        if (!t.deadline) return null;
        var d = new Date(t.deadline);
        d.setHours(0, 0, 0, 0);
        return Math.round((d - now) / 86400000);
      }
      function pendingCompare(a, b) {
        var da = deadlineDiffDays(a), db = deadlineDiffDays(b);
        if (da !== null && db !== null) return da - db;
        if (da !== null) return -1;
        if (db !== null) return 1;
        return (b.created_at || 0) - (a.created_at || 0);
      }
      var pinned = [], pending = [], done = [];
      arr.forEach(function(t) {
        var e = enrich(t);
        if (e.status === 'done') done.push(e);
        else if (e.priority === 1) pinned.push(e);
        else pending.push(e);
      });
      pending.sort(pendingCompare);
      done.sort(function(a, b) { return (b.completed_at || 0) - (a.completed_at || 0); });
      return { pending: pinned.concat(pending), done: done };
    }
    // 今日完成计数
    var todayStart = (function() { var d = new Date(); d.setHours(0,0,0,0); return d.getTime(); })();
    function countTodayDone(arr) {
      return arr.filter(function(t) { return t.completed_at && t.completed_at >= todayStart; }).length;
    }
    // 已完成项的展示字段增强：来源标签 + 完成时间文案 + 是否今日完成
    function enrichDone(t) {
      var source = '';
      if (t.category === 'custom') source = '我的待办';
      else if (t.sub_stage_name) source = '来自' + t.sub_stage_name + '中的下一步准备';
      else if (t.stage_name) source = '来自' + t.stage_name + '中的下一步准备';
      var completedText = '';
      if (t.completed_at) {
        var diff = todayStart - new Date(new Date(t.completed_at).setHours(0,0,0,0)).getTime();
        var todayDiff = Math.round(diff / 86400000);
        var hh = new Date(t.completed_at).getHours();
        var mm = new Date(t.completed_at).getMinutes();
        var timeStr = (hh < 10 ? '0' + hh : '' + hh) + ':' + (mm < 10 ? '0' + mm : '' + mm);
        if (todayDiff <= 0) completedText = timeStr;
        else if (todayDiff === 1) completedText = '昨天 ' + timeStr;
        else if (todayDiff < 7) completedText = todayDiff + '天前';
        else completedText = '上周';
      }
      return Object.assign({}, t, {
        sourceText: source,
        completedText: completedText,
        isToday: t.completed_at && t.completed_at >= todayStart
      });
    }

    // === 🛒 下一步准备：按"目标子阶段"分组 ===
    // 规则（V1.10 第六轮：分组从"来源子阶段"改为"目标阶段"）：
    //   - 子阶段 A 的 next_prepare 是为"下一个子阶段 B"做的准备
    //   - 分组头："为 B 做准备"（B = A 的下一个子阶段），来源 A 降级为项上的小标签
    //   - 最后一个子阶段的 next_prepare 无下一目标 → 归入"为入住做准备"
    //   - 阶段筛选按目标阶段过滤；目标状态决定折叠（completed 折叠，其余展开）
    var allSubs = [];
    stages.forEach(function(stage) {
      (stage.sub_stages || []).forEach(function(sub) {
        allSubs.push({
          stage_id: stage.id, stage_name: stage.name,
          sub_id: sub.id, sub_name: sub.name, sub_icon: sub.icon || '🔨',
          status: subStageStatus[sub.id] || 'pending'
        });
      });
    });
    // 取子阶段 A（globalIdx）的下一目标 B
    function getTarget(globalIdx) {
      if (globalIdx < allSubs.length - 1) {
        var nxt = allSubs[globalIdx + 1];
        return {
          sub_id: nxt.sub_id, sub_name: nxt.sub_name, sub_icon: nxt.sub_icon,
          stage_id: nxt.stage_id, stage_name: nxt.stage_name, isFinal: false
        };
      }
      return { sub_id: '__final__', sub_name: '入住', sub_icon: '🏡', stage_id: '__final__', stage_name: '收尾准备', isFinal: true };
    }
    // 按目标阶段聚合
    // V1.13：从未开始子阶段的 subStageDetails 静态读取 next_prepare 作为虚拟项合并进分组
    //   使采购/约人/确认等准备项在子阶段未开始时也可见，与节点详情维度一致，消除割裂感
    var checkStatus = this.data.todoCheckStatus || {};
    var targetByStage = {};  // key: target stage_id
    allSubs.forEach(function(s, idx) {
      var sourceTodos = prepIndex[s.sub_id] || [];
      // 合并静态 next_prepare：未生成真实 todo 的项作为虚拟待办
      var staticPreps = [];
      var sd = subStageDetails[s.sub_id];
      if (sd && sd.next_prepare) {
        sd.next_prepare.forEach(function(prepItem, pIdx) {
          var text = (prepItem && typeof prepItem === 'object') ? String(prepItem.text || '').trim() : String(prepItem).trim();
          if (!text) return;
          var type = (prepItem && typeof prepItem === 'object') ? String(prepItem.type || '') : '';
          // 已有对应真实 todo（按标题匹配）则不重复构建虚拟项
          var hasReal = sourceTodos.some(function(rt) { return String(rt.title || '').trim() === text; });
          if (hasReal) return;
          var checkKey = s.sub_id + '_next_prepare_' + pIdx;
          var isDone = checkStatus[checkKey] ? true : false;
          staticPreps.push({
            id: 'virtual_' + checkKey,
            _id: '',
            title: text,
            status: isDone ? 'done' : 'pending',
            prepare_type: type,
            priority: 0,
            deadline: 0,
            content: '',
            category: 'next_prepare',
            type: 'system',
            stage_id: s.stage_id,
            stage_name: s.stage_name,
            sub_stage_id: s.sub_id,
            sub_stage_name: s.sub_name,
            isVirtual: true,
            checkKey: checkKey,
            completed_at: 0
          });
        });
      }
      var merged = sourceTodos.concat(staticPreps);
      if (merged.length === 0) return;
      var target = getTarget(idx);
      if (filter !== 'all' && filter !== target.stage_id) return;
      if (!targetByStage[target.stage_id]) {
        targetByStage[target.stage_id] = {
          stage_id: target.stage_id, stage_name: target.stage_name, items: []
        };
      }
      targetByStage[target.stage_id].items.push({ source: s, target: target, todos: merged });
    });

    var groups = [];
    var totalAll = 0;
    var doneAll = 0;
    var doneFlatList = [];  // 已完成项全局平铺列表（已完成 tab 用，按 completed_at 倒序）
    // V1.13：采购统计（跨阶段汇总 material 项，"只看采购"过滤态展示用）
    var purchaseTotal = 0;
    var purchaseDone = 0;
    var stageOrder = stages.map(function(s) { return s.id; }).concat(['__final__']);
    stageOrder.forEach(function(sid) {
      var tp = targetByStage[sid];
      if (!tp) return;
      var subGroups = [];
      tp.items.forEach(function(item) {
        var split = splitTodos(item.todos);
        if (split.pending.length === 0 && split.done.length === 0) return;
        // V1.13：虚拟项（未开始子阶段的静态准备项）参与总数，但不计入 doneAll/doneFlatList
        //   原因：虚拟项勾选仅本地标记，未落库；落库后（子阶段开始同步）才计入正式完成统计
        var virDone = split.done.filter(function(t) { return t.isVirtual; }).length;
        totalAll += split.pending.length + split.done.length;
        doneAll += split.done.length - virDone;
        // 采购统计：material 类型项（含真实 todo 与虚拟项）
        split.pending.forEach(function(t) {
          if (t.prepare_type === 'material') purchaseTotal++;
        });
        split.done.forEach(function(t) {
          if (t.prepare_type === 'material') {
            purchaseTotal++;
            purchaseDone++;
          }
        });
        var tgt = item.target;
        var tgtStatus = tgt.isFinal ? 'pending' : (subStageStatus[tgt.sub_id] || 'pending');
        var isInProgress = tgtStatus === 'in_progress';
        var isCompleted = tgtStatus === 'completed';
        // 已完成项收集到全局 doneFlatList（仅真实 todo，虚拟项无完成时间不入时间线）
        split.done.forEach(function(d) { if (!d.isVirtual) doneFlatList.push(enrichDone(d)); });
        subGroups.push({
          key: tp.stage_id + '_' + tgt.sub_id + '_' + item.source.sub_id,
          subId: tgt.sub_id,
          subName: tgt.sub_name,             // 目标名（分组头用）
          sourceName: item.source.sub_name,  // 来源名（项标签用）
          icon: tgt.sub_icon || '🎯',
          status: tgtStatus,
          statusText: tgt.isFinal ? '待准备' : (isInProgress ? '进行中' : (isCompleted ? '已完成' : '未开始')),
          isInProgress: isInProgress,
          isCompleted: isCompleted,
          isPending: !isInProgress && !isCompleted,
          prepTodos: split.pending,          // 待办项（默认展开）
          subTotal: split.pending.length + split.done.length,
          subDone: split.done.length
        });
      });
      if (subGroups.length === 0) return;
      var stageDone = subGroups.reduce(function(s, g) { return s + g.subDone; }, 0);
      var stageTotal = subGroups.reduce(function(s, g) { return s + g.subTotal; }, 0);
      groups.push({
        key: tp.stage_id,
        stage_id: tp.stage_id,
        stage_name: tp.stage_name,
        subGroups: subGroups,
        doneCount: stageDone,
        totalCount: stageTotal,
        hasInProgress: subGroups.some(function(g) { return g.isInProgress; }),
        allCompleted: subGroups.length > 0 && subGroups.every(function(g) { return g.isCompleted; })
      });
    });

    // === 📝 我的待办：按阶段分组（custom 按阶段归类，不按子阶段归类） ===
    var myTodoGroups = [];
    var myTodoTotal = 0;
    var myTodoDone = 0;
    stages.forEach(function(stage) {
      if (filter !== 'all' && filter !== stage.id) return;
      var stageCustoms = customIndex[stage.id] || [];
      if (stageCustoms.length === 0) return;
      var split = splitTodos(stageCustoms);
      if (split.pending.length === 0 && split.done.length === 0) return;
      // 已完成项收集到全局 doneFlatList
      split.done.forEach(function(d) { doneFlatList.push(enrichDone(d)); });
      myTodoGroups.push({
        key: stage.id,
        stage_id: stage.id,
        stage_name: stage.name,
        todos: split.pending,            // 待办项（默认展开）
        doneCount: split.done.length,
        totalCount: split.pending.length + split.done.length
      });
      myTodoTotal += split.pending.length + split.done.length;
      myTodoDone += split.done.length;
    });
    // 未归类（stage_id 为空）的 custom 待办归入"其他"
    var orphanCustoms = customIndex['_none'] || [];
    if (orphanCustoms.length > 0 && filter === 'all') {
      var splitOrphan = splitTodos(orphanCustoms);
      if (splitOrphan.pending.length > 0 || splitOrphan.done.length > 0) {
        splitOrphan.done.forEach(function(d) { doneFlatList.push(enrichDone(d)); });
        myTodoGroups.push({
          key: '_none',
          stage_id: '_none',
          stage_name: '其他',
          todos: splitOrphan.pending,
          doneCount: splitOrphan.done.length,
          totalCount: splitOrphan.pending.length + splitOrphan.done.length
        });
        myTodoTotal += splitOrphan.pending.length + splitOrphan.done.length;
        myTodoDone += splitOrphan.done.length;
      }
    }

    totalAll += myTodoTotal;
    doneAll += myTodoDone;

    var totalTodayDone = countTodayDone(doneFlatList);
    // doneFlatList 按完成时间倒序（splitTodos 内部已排，但跨来源合并后需重排）
    doneFlatList.sort(function(a, b) { return (b.completed_at || 0) - (a.completed_at || 0); });
    // 拆分今日 / 更早
    var doneTodayList = doneFlatList.filter(function(t) { return t.isToday; });
    var doneEarlierList = doneFlatList.filter(function(t) { return !t.isToday; });

    // 初始化折叠状态：
    //   - 阶段：含进行中子阶段默认展开，其余默认折叠
    //   - 子阶段待办区：已完成子阶段默认折叠，进行中/待开始默认展开
    // 保留用户已手动操作的折叠状态，仅对新出现的 key 初始化
    var existingStages = this.data.collapsedStages || {};
    var existingSections = this.data.collapsedSections || {};
    var collapsedStages = {};
    var collapsedSections = {};
    groups.forEach(function(g) {
      collapsedStages[g.stage_id] = (g.stage_id in existingStages) ? existingStages[g.stage_id] : !g.hasInProgress;
      g.subGroups.forEach(function(sg) {
        var prepKey = sg.subId + '_prepares';
        collapsedSections[prepKey] = (prepKey in existingSections) ? existingSections[prepKey] : sg.isCompleted;
      });
    });
    myTodoGroups.forEach(function(g) {
      var myTodoKey = g.stage_id + '_mytodo';
      collapsedSections[myTodoKey] = (myTodoKey in existingSections) ? existingSections[myTodoKey] : false;
    });
    // V1.13：autoExpandPurchase 首屏已通过 onlyPurchase 过滤实现，无需额外展开处理
    if (this.data.autoExpandPurchase) {
      this.setData({ autoExpandPurchase: false });
    }

    this.setData({
      stageGroups: groups,
      myTodoGroups: myTodoGroups,
      purchaseTotal: purchaseTotal,
      purchaseDone: purchaseDone,
      doneTodayList: doneTodayList,
      doneEarlierList: doneEarlierList,
      pendingCount: totalAll - doneAll,
      totalCount: totalAll,
      doneCount: doneAll,
      todayDoneCount: totalTodayDone,
      collapsedStages: collapsedStages,
      collapsedSections: collapsedSections
    });
  },

  switchFilter: function(e) {
    var id = e.currentTarget.dataset.id;
    this.setData({ currentFilter: id });
    this._renderList();
  },

  // 切换状态 tab（待办 / 已完成）
  switchStatusTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeStatusTab) return;
    this.setData({ activeStatusTab: tab });
  },

  // 点击待办 → 切换完成状态
  // 乐观更新：立即调整统计与今日完成数，给用户即时反馈，再落库
  toggleDone: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    if (!id) return;
    var newStatus = status === 'done' ? 'pending' : 'done';
    var that = this;
    // 乐观更新统计：完成则 doneCount+1（今日完成可能+1），恢复则 doneCount-1（今日完成可能-1）
    var doneDelta = newStatus === 'done' ? 1 : -1;
    var todayDelta = 0;
    if (newStatus === 'done') todayDelta = 1;
    else {
      // 恢复时，若该项是今日完成的，今日完成 -1（保守：无法立即判断则不减，落库后 _renderList 会修正）
      todayDelta = 0;
    }
    var patch = {
      doneCount: Math.max(0, this.data.doneCount + doneDelta),
      pendingCount: Math.max(0, this.data.pendingCount - doneDelta),
      todayDoneCount: Math.max(0, this.data.todayDoneCount + todayDelta)
    };
    this.setData(patch);
    if (newStatus === 'done') {
      wx.showToast({ title: '已完成', icon: 'success', duration: 800 });
    }
    todoStore.updateTodo(id, { status: newStatus }, function() {
      // 落库后重新渲染，修正乐观更新可能的不精确
      if (!that._isUnloaded) that.loadTodos();
    });
  },

  // 方案C：切换未开始子阶段虚拟待办的本地勾选状态（不落库）
  toggleRefDone: function(e) {
    var key = e.currentTarget.dataset.checkKey;
    if (!key) return;
    var checkStatus = this.data.todoCheckStatus || {};
    checkStatus[key] = !checkStatus[key];
    wx.setStorageSync('todoCheckStatus', checkStatus);
    // 本地勾选状态已写入，同步到云端
    getApp().pushAllToCloud();
    this.setData({ todoCheckStatus: checkStatus });
    this._renderList();
  },

  // 🛒 采购清单勾选：有真实 todo 则落库，无则本地勾选
  // V1.13：采购内嵌方案 — "只看采购"过滤开关
  // 开启后非 material 项在 wxml 中通过 wx:if 隐藏，满足跨阶段总览采购需求
  toggleOnlyPurchase: function() {
    this.setData({ onlyPurchase: !this.data.onlyPurchase });
  },

  // V1.13：准备项勾选分发（小程序 catchtap 不支持动态方法名，统一入口）
  // 虚拟项（未开始子阶段）→ 本地勾选 toggleRefDone；真实 todo → 落库 toggleDone
  togglePrepItem: function(e) {
    var isVirtual = e.currentTarget.dataset.isVirtual;
    if (isVirtual) {
      this.toggleRefDone(e);
    } else {
      this.toggleDone(e);
    }
  },

  togglePurchaseDone: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    var checkKey = e.currentTarget.dataset.checkKey;
    var newStatus = status === 'done' ? 'pending' : 'done';
    var that = this;
    if (id) {
      // 真实 todo：落库
      todoStore.updateTodo(id, { status: newStatus }, function() {
        if (!that._isUnloaded) that.loadTodos();
      });
    } else if (checkKey) {
      // 虚拟项：本地勾选
      var checkStatus = that.data.todoCheckStatus || {};
      checkStatus[checkKey] = !checkStatus[checkKey];
      wx.setStorageSync('todoCheckStatus', checkStatus);
      getApp().pushAllToCloud();
      that.setData({ todoCheckStatus: checkStatus });
      that._renderList();
    }
  },

  // 长按 → 操作菜单
  onLongPress: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    var that = this;
    wx.showActionSheet({
      itemList: ['置顶', '编辑', '删除'],
      success: function(res) {
        if (res.tapIndex === 0) {
          todoStore.updateTodo(id, { priority: 1 }, function() {
            that.loadTodos();
          });
        } else if (res.tapIndex === 1) {
          that._editTodo(id);
        } else if (res.tapIndex === 2) {
          wx.showModal({
            title: '确认删除',
            content: '删除后不可恢复，确定删除？',
            success: function(r) {
              if (r.confirm) {
                todoStore.deleteTodo(id, function() {
                  that.loadTodos();
                });
              }
            }
          });
        }
      }
    });
  },

  // 折叠/展开阶段
  toggleStage: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var collapsed = this.data.collapsedStages || {};
    collapsed[stageId] = !collapsed[stageId];
    this.setData({ collapsedStages: collapsed });
  },

  // 折叠/展开分区
  toggleSection: function(e) {
    var key = e.currentTarget.dataset.key;
    var collapsed = this.data.collapsedSections || {};
    collapsed[key] = !collapsed[key];
    this.setData({ collapsedSections: collapsed });
  },

  // 跳转子阶段详情
  goToDetail: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var subId = e.currentTarget.dataset.subId;
    if (stageId && subId) {
      wx.navigateTo({ url: '/pages/progress/detail?stageId=' + stageId + '&subId=' + subId });
    }
  },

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

  // V1.11：next_prepare 动作类型 → 图标（material🛒/contact📞/handover✋/confirm✓/other 空）
  _prepTypeIcon: function(type) {
    if (type === 'material') return '🛒';
    if (type === 'contact') return '📞';
    if (type === 'handover') return '✋';
    if (type === 'confirm') return '✓';
    return '';
  },

  _editTodo: function(id) {
    var all = this.data.allTodos || [];
    var target = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id || all[i]._id === id) { target = all[i]; break; }
    }
    if (!target) return;
    var deadlineStr = '';
    if (target.deadline) {
      var dd = new Date(target.deadline);
      deadlineStr = dd.getFullYear() + '-' +
        String(dd.getMonth() + 1).padStart(2, '0') + '-' +
        String(dd.getDate()).padStart(2, '0');
    }
    this.setData({
      formVisible: true,
      editingId: id,
      formData: {
        title: target.title || '',
        content: target.content || '',
        stage_id: target.stage_id || '',
        stage_name: target.stage_name || '',
        deadlineStr: deadlineStr
      }
    });
  },

  openAddForm: function() {
    this.setData({
      formVisible: true,
      editingId: '',
      formData: { title: '', content: '', stage_id: '', stage_name: '', deadlineStr: '' }
    });
  },

  closeForm: function() {
    this.setData({ formVisible: false });
  },

  onTitleInput: function(e) {
    this.setData({ 'formData.title': e.detail.value });
  },

  onContentInput: function(e) {
    this.setData({ 'formData.content': e.detail.value });
  },

  onStageChange: function(e) {
    var idx = e.detail.value;
    var stage = this.data.stageOptions[idx];
    if (stage) {
      this.setData({ 'formData.stage_id': stage.id, 'formData.stage_name': stage.name });
    }
  },

  onDeadlineChange: function(e) {
    this.setData({ 'formData.deadlineStr': e.detail.value });
  },

  submitForm: function() {
    var data = this.data.formData;
    if (!data.title || !data.title.trim()) {
      wx.showToast({ title: '请输入待办标题', icon: 'none' });
      return;
    }
    var deadline = 0;
    if (data.deadlineStr) {
      deadline = new Date(data.deadlineStr + 'T00:00:00').getTime();
    }
    var that = this;
    var payload = {
      title: data.title.trim(),
      content: data.content || '',
      stage_id: data.stage_id || '',
      stage_name: data.stage_name || '',
      deadline: deadline
    };

    if (this.data.editingId) {
      todoStore.updateTodo(this.data.editingId, payload, function() {
        wx.showToast({ title: '已保存', icon: 'success' });
        that.setData({ formVisible: false });
        that.loadTodos();
      });
    } else {
      todoStore.addTodo(payload, function() {
        wx.showToast({ title: '已添加', icon: 'success' });
        that.setData({ formVisible: false });
        that.loadTodos();
      });
    }
  },

  onUnload: function() {
    this._isUnloaded = true;
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修待办，一起装个家',
      path: '/pages/todo/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修待办，一起装个家',
      query: ''
    };
  }
});
