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
    todayDoneCount: 0,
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

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var filters = [{ id: 'all', name: '全部' }];
    var options = [];
    stages.forEach(function(stage) {
      filters.push({ id: stage.id, name: stage.name });
      options.push({ id: stage.id, name: stage.name });
    });
    this.setData({ stageFilters: filters, stageOptions: options });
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
        urgent: that._isUrgent(t.deadline)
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
    var targetByStage = {};  // key: target stage_id
    allSubs.forEach(function(s, idx) {
      var sourceTodos = prepIndex[s.sub_id] || [];
      if (sourceTodos.length === 0) return;
      var target = getTarget(idx);
      if (filter !== 'all' && filter !== target.stage_id) return;
      if (!targetByStage[target.stage_id]) {
        targetByStage[target.stage_id] = {
          stage_id: target.stage_id, stage_name: target.stage_name, items: []
        };
      }
      targetByStage[target.stage_id].items.push({ source: s, target: target, todos: sourceTodos });
    });

    var groups = [];
    var totalAll = 0;
    var doneAll = 0;
    var stageOrder = stages.map(function(s) { return s.id; }).concat(['__final__']);
    stageOrder.forEach(function(sid) {
      var tp = targetByStage[sid];
      if (!tp) return;
      var subGroups = [];
      tp.items.forEach(function(item) {
        var split = splitTodos(item.todos);
        if (split.pending.length === 0 && split.done.length === 0) return;
        totalAll += split.pending.length + split.done.length;
        doneAll += split.done.length;
        var tgt = item.target;
        var tgtStatus = tgt.isFinal ? 'pending' : (subStageStatus[tgt.sub_id] || 'pending');
        var isInProgress = tgtStatus === 'in_progress';
        var isCompleted = tgtStatus === 'completed';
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
          doneTodos: split.done,             // 已完成项（默认折叠）
          doneTodayCount: countTodayDone(split.done),
          subTotal: split.pending.length + split.done.length,
          subDone: split.done.length
        });
      });
      if (subGroups.length === 0) return;
      var stageDone = subGroups.reduce(function(s, g) { return s + g.subDone; }, 0);
      var stageTotal = subGroups.reduce(function(s, g) { return s + g.subTotal; }, 0);
      var stageTodayDone = subGroups.reduce(function(s, g) { return s + g.doneTodayCount; }, 0);
      groups.push({
        key: tp.stage_id,
        stage_id: tp.stage_id,
        stage_name: tp.stage_name,
        subGroups: subGroups,
        doneCount: stageDone,
        totalCount: stageTotal,
        todayDoneCount: stageTodayDone,
        hasInProgress: subGroups.some(function(g) { return g.isInProgress; }),
        allCompleted: subGroups.length > 0 && subGroups.every(function(g) { return g.isCompleted; })
      });
    });

    // === 📝 我的待办：按阶段分组（custom 按阶段归类，不按子阶段归类） ===
    var myTodoGroups = [];
    var myTodoTotal = 0;
    var myTodoDone = 0;
    var myTodoTodayDone = 0;
    stages.forEach(function(stage) {
      if (filter !== 'all' && filter !== stage.id) return;
      var stageCustoms = customIndex[stage.id] || [];
      if (stageCustoms.length === 0) return;
      var split = splitTodos(stageCustoms);
      if (split.pending.length === 0 && split.done.length === 0) return;
      var stageTodayDone = countTodayDone(split.done);
      myTodoGroups.push({
        key: stage.id,
        stage_id: stage.id,
        stage_name: stage.name,
        todos: split.pending,            // 待办项（默认展开）
        doneTodos: split.done,            // 已完成项（默认折叠）
        doneCount: split.done.length,
        totalCount: split.pending.length + split.done.length,
        todayDoneCount: stageTodayDone
      });
      myTodoTotal += split.pending.length + split.done.length;
      myTodoDone += split.done.length;
      myTodoTodayDone += stageTodayDone;
    });
    // 未归类（stage_id 为空）的 custom 待办归入"其他"
    var orphanCustoms = customIndex['_none'] || [];
    if (orphanCustoms.length > 0 && filter === 'all') {
      var splitOrphan = splitTodos(orphanCustoms);
      if (splitOrphan.pending.length > 0 || splitOrphan.done.length > 0) {
        var orphanTodayDone = countTodayDone(splitOrphan.done);
        myTodoGroups.push({
          key: '_none',
          stage_id: '_none',
          stage_name: '其他',
          todos: splitOrphan.pending,
          doneTodos: splitOrphan.done,
          doneCount: splitOrphan.done.length,
          totalCount: splitOrphan.pending.length + splitOrphan.done.length,
          todayDoneCount: orphanTodayDone
        });
        myTodoTotal += splitOrphan.pending.length + splitOrphan.done.length;
        myTodoDone += splitOrphan.done.length;
        myTodoTodayDone += orphanTodayDone;
      }
    }

    totalAll += myTodoTotal;
    doneAll += myTodoDone;
    var totalTodayDone = groups.reduce(function(s, g) { return s + (g.todayDoneCount || 0); }, 0) + myTodoTodayDone;

    // 初始化折叠状态：
    //   - 阶段：含进行中子阶段默认展开，其余默认折叠
    //   - 子阶段待办区：已完成子阶段默认折叠，进行中/待开始默认展开
    //   - 已完成待办区（_done）：默认折叠（true），保留用户手动操作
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
        var doneKey = sg.subId + '_done';
        collapsedSections[doneKey] = (doneKey in existingSections) ? existingSections[doneKey] : true;
      });
    });
    myTodoGroups.forEach(function(g) {
      var myTodoKey = g.stage_id + '_mytodo';
      collapsedSections[myTodoKey] = (myTodoKey in existingSections) ? existingSections[myTodoKey] : false;
      var myDoneKey = g.stage_id + '_mydone';
      collapsedSections[myDoneKey] = (myDoneKey in existingSections) ? existingSections[myDoneKey] : true;
    });

    this.setData({
      stageGroups: groups,
      myTodoGroups: myTodoGroups,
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

  // 点击待办 → 切换完成状态
  toggleDone: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    if (!id) return;
    var newStatus = status === 'done' ? 'pending' : 'done';
    var that = this;
    todoStore.updateTodo(id, { status: newStatus }, function() {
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
