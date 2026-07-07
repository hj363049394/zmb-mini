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
    // 排序：置顶 > pending（内部按 deadline 升序，已逾期最前，无 deadline 按创建时间倒序）> done
    function sortTodos(arr) {
      var now = new Date();
      now.setHours(0, 0, 0, 0);
      function deadlineDiffDays(t) {
        if (!t.deadline) return null;
        var d = new Date(t.deadline);
        d.setHours(0, 0, 0, 0);
        return Math.round((d - now) / 86400000);
      }
      // pending 内部排序：有 deadline 的按日期升序（含已逾期负数排最前），无 deadline 的按 created_at 倒序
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
      return pinned.concat(pending).concat(done);
    }

    // === 🛒 我要准备：按阶段分组（next_prepare 按子阶段归类） ===
    var groups = [];
    var totalAll = 0;
    var doneAll = 0;
    stages.forEach(function(stage) {
      if (filter !== 'all' && filter !== stage.id) return;
      var subs = stage.sub_stages || [];
      var subGroups = [];

      subs.forEach(function(sub) {
        var status = subStageStatus[sub.id] || 'pending';
        var details = subStageDetails[sub.id];
        if (!details) return;  // 无详情数据的子阶段跳过

        var isInProgress = status === 'in_progress';
        var isCompleted = status === 'completed';
        var isPending = status === 'pending';
        var checkStatus = that.data.todoCheckStatus || {};

        // 我要准备：进行中=可勾选待办；未开始=虚拟可勾选；已完成=带划线参考项（支持恢复待办）
        var prepTodos = isInProgress ? sortTodos(prepIndex[sub.id] || []) : [];
        var prepVirtual = (isPending && details.next_prepare.length > 0)
          ? details.next_prepare.map(function(text, idx) {
              var key = sub.id + '_next_prepare_' + idx;
              return { text: text, checkKey: key, checked: !!checkStatus[key] };
            })
          : [];
        var prepRef = (isCompleted && details.next_prepare.length > 0)
          ? details.next_prepare.map(function(text) { return { text: text }; })
          : [];

        if (prepTodos.length === 0 && prepRef.length === 0 && prepVirtual.length === 0) return;

        // 统计（仅进行中真实待办纳入，虚拟待办不纳入顶部统计）
        var subTotal = prepTodos.length;
        var subDone = prepTodos.filter(function(t){return t.status==='done';}).length;
        totalAll += subTotal;
        doneAll += subDone;

        // 虚拟待办本地勾选进度（仅展示用）
        var prepVirtDone = prepVirtual.filter(function(v){return v.checked;}).length;

        subGroups.push({
          key: stage.id + '_' + sub.id,
          subId: sub.id,
          subName: sub.name,
          icon: sub.icon || '🔨',
          status: status,
          statusText: isInProgress ? '进行中' : (isCompleted ? '已完成' : '未开始'),
          isInProgress: isInProgress,
          isCompleted: isCompleted,
          isPending: isPending,
          prepTodos: prepTodos,
          prepVirtual: prepVirtual,
          prepRef: prepRef,
          subTotal: subTotal,
          subDone: subDone,
          prepVirtDone: prepVirtDone,
          prepVirtTotal: prepVirtual.length
        });
      });

      if (subGroups.length === 0) return;

      var stageDone = subGroups.reduce(function(s, g) { return s + g.subDone; }, 0);
      var stageTotal = subGroups.reduce(function(s, g) { return s + g.subTotal; }, 0);

      groups.push({
        key: stage.id,
        stage_id: stage.id,
        stage_name: stage.name,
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
      var sorted = sortTodos(stageCustoms);
      var stageDone = sorted.filter(function(t){return t.status==='done';}).length;
      myTodoGroups.push({
        key: stage.id,
        stage_id: stage.id,
        stage_name: stage.name,
        todos: sorted,
        doneCount: stageDone,
        totalCount: sorted.length
      });
      myTodoTotal += sorted.length;
      myTodoDone += stageDone;
    });
    // 未归类（stage_id 为空）的 custom 待办归入"其他"
    var orphanCustoms = customIndex['_none'] || [];
    if (orphanCustoms.length > 0 && filter === 'all') {
      var sortedOrphan = sortTodos(orphanCustoms);
      var orphanDone = sortedOrphan.filter(function(t){return t.status==='done';}).length;
      myTodoGroups.push({
        key: '_none',
        stage_id: '_none',
        stage_name: '其他',
        todos: sortedOrphan,
        doneCount: orphanDone,
        totalCount: sortedOrphan.length
      });
      myTodoTotal += sortedOrphan.length;
      myTodoDone += orphanDone;
    }

    totalAll += myTodoTotal;
    doneAll += myTodoDone;

    // 初始化折叠状态：进行中阶段默认展开，其他折叠
    // 保留用户已手动操作的折叠状态，仅对新出现的 stage/sub 初始化
    var existingStages = this.data.collapsedStages || {};
    var existingSections = this.data.collapsedSections || {};
    var collapsedStages = {};
    var collapsedSections = {};
    groups.forEach(function(g) {
      collapsedStages[g.stage_id] = (g.stage_id in existingStages)
        ? existingStages[g.stage_id]
        : !g.hasInProgress;
      g.subGroups.forEach(function(sg) {
        var prepKey = sg.subId + '_prepares';
        collapsedSections[prepKey] = (prepKey in existingSections) ? existingSections[prepKey] : !sg.isInProgress;
      });
    });
    myTodoGroups.forEach(function(g) {
      var myTodoKey = g.stage_id + '_mytodo';
      collapsedSections[myTodoKey] = (myTodoKey in existingSections) ? existingSections[myTodoKey] : false;
    });

    this.setData({
      stageGroups: groups,
      myTodoGroups: myTodoGroups,
      totalCount: totalAll,
      doneCount: doneAll,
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

  // 恢复已完成的子阶段为待办状态（pending）
  // 用于：用户在待办清单中把已完成的子阶段恢复成未开始，重新对待办事项进行操作
  restoreSubStage: function(e) {
    var subId = e.currentTarget.dataset.subId;
    if (!subId) return;
    var that = this;
    wx.showModal({
      title: '恢复待办',
      content: '将该子阶段恢复为待办状态，相关待办事项可重新操作。确定恢复？',
      success: function(r) {
        if (!r.confirm) return;
        var type = wx.getStorageSync('decoration_type') || 'rough';
        var subStageStatus = wx.getStorageSync(type + '_subStageStatus') || {};
        subStageStatus[subId] = 'pending';
        wx.setStorageSync(type + '_subStageStatus', subStageStatus);
        getApp().pushAllToCloud();
        // 恢复该子阶段已 done 的系统待办为 pending（与 detail 页 _revertSubStageTodos 一致）
        var allTodos = todoStore.getLocalTodos();
        allTodos.forEach(function(t) {
          if (t.sub_stage_id === subId && t.type === 'system' && t.category === 'next_prepare' && t.status === 'done') {
            todoStore.updateTodo(t.id || t._id, { status: 'pending' }, function() {});
          }
        });
        wx.showToast({ title: '已恢复待办', icon: 'success' });
        that.loadTodos();
      }
    });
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
