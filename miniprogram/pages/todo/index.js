var stagesData = require('../../data/stages.js');
var todoStore = require('../../data/todoStore.js');
var subStageDetails = require('../../data/subStageDetails.js');

Page({
  data: {
    // 阶段筛选 tabs（全部 + 各阶段）
    stageFilters: [],
    stageOptions: [],
    currentFilter: 'all',
    // 计划中总览：所有进行中子阶段
    inProgressCards: [],
    inProgressTotal: 0,
    // 按阶段分组列表
    stageGroups: [],
    // 阶段折叠状态：{ stageId: true/false }
    collapsedStages: {},
    // 分区折叠状态：{ stageId_prepares: bool, stageId_constructions: bool }
    collapsedSections: {},
    // 方案C：未开始子阶段待办的本地勾选状态 { 'sub_xxx_what_to_do_0': true }
    todoCheckStatus: {},
    // 统计
    totalCount: 0,
    doneCount: 0,
    doneRate: 0,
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

  // 渲染：计划中总览 + 按阶段分组（含所有子阶段）
  _renderList: function() {
    var filter = this.data.currentFilter;
    var all = this.data.allTodos;
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var subStageStatus = wx.getStorageSync(type + '_subStageStatus') || {};

    var that = this;
    // 待办按 sub_stage_id + category 分组索引
    var todoIndex = {};
    all.forEach(function(t) {
      var key = (t.sub_stage_id || '') + '|' + (t.category || '');
      if (!todoIndex[key]) todoIndex[key] = [];
      todoIndex[key].push(t);
    });

    // 补充展示字段
    function enrich(t) {
      return Object.assign({}, t, {
        id: t.id || t._id,
        deadlineText: that._formatDeadline(t.deadline),
        urgent: that._isUrgent(t.deadline)
      });
    }
    function sortTodos(arr) {
      var pinned = [], pending = [], done = [];
      arr.forEach(function(t) {
        var e = enrich(t);
        if (e.status === 'done') done.push(e);
        else if (e.priority === 1) pinned.push(e);
        else pending.push(e);
      });
      return pinned.concat(pending).concat(done);
    }

    // === 计划中总览：所有进行中子阶段 ===
    var inProgressCards = [];
    stages.forEach(function(stage) {
      (stage.sub_stages || []).forEach(function(sub, idx) {
        if (subStageStatus[sub.id] === 'in_progress') {
          var details = subStageDetails[sub.id] || { what_to_do: [], next_prepare: [] };
          var todoStat = that._calcSubTodoStat(all, sub.id);
          inProgressCards.push({
            key: stage.id + '_' + sub.id,
            stageId: stage.id,
            subId: sub.id,
            stageName: stage.name,
            subName: sub.name,
            icon: sub.icon || '🔨',
            index: idx + 1,
            total: (stage.sub_stages || []).length,
            percent: todoStat.total > 0 ? Math.round(todoStat.done / todoStat.total * 100) : 0,
            todoDone: todoStat.done,
            todoTotal: todoStat.total,
            prepDone: todoStat.prepDone,
            prepTotal: todoStat.prepTotal,
            whatToDoCount: details.what_to_do.length,
            nextPrepareCount: details.next_prepare.length
          });
        }
      });
    });

    // === 按阶段分组：所有阶段所有子阶段 ===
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

        // 我要准备：进行中=可勾选待办；未开始=虚拟可勾选；已完成=只读参考
        var prepTodos = isInProgress ? sortTodos(todoIndex[sub.id + '|next_prepare'] || []) : [];
        var prepVirtual = (isPending && details.next_prepare.length > 0)
          ? details.next_prepare.map(function(text, idx) {
              var key = sub.id + '_next_prepare_' + idx;
              return { text: text, checkKey: key, checked: !!checkStatus[key] };
            })
          : [];
        var prepRef = (isCompleted && details.next_prepare.length > 0)
          ? details.next_prepare.map(function(text) { return { text: text }; })
          : [];
        // 自定义待办（仅进行中子阶段有）
        var customTodos = isInProgress ? sortTodos((all.filter(function(t) {
          return t.type === 'custom' && t.sub_stage_id === sub.id;
        })) || []) : [];

        // 施工进度：进行中=可勾选待办；未开始=虚拟可勾选；已完成=只读参考
        var constTodos = isInProgress ? sortTodos(todoIndex[sub.id + '|what_to_do'] || []) : [];
        var constVirtual = (isPending && details.what_to_do.length > 0)
          ? details.what_to_do.map(function(text, idx) {
              var key = sub.id + '_what_to_do_' + idx;
              return { text: text, checkKey: key, checked: !!checkStatus[key] };
            })
          : [];
        var constRef = (isCompleted && details.what_to_do.length > 0)
          ? details.what_to_do.map(function(text) { return { text: text }; })
          : [];

        if (prepTodos.length === 0 && prepRef.length === 0 && prepVirtual.length === 0
            && constTodos.length === 0 && constRef.length === 0 && constVirtual.length === 0
            && customTodos.length === 0) return;

        // 统计（仅进行中真实待办纳入，虚拟待办不纳入顶部统计）
        var subTotal = prepTodos.length + constTodos.length + customTodos.length;
        var subDone = prepTodos.filter(function(t){return t.status==='done';}).length
          + constTodos.filter(function(t){return t.status==='done';}).length
          + customTodos.filter(function(t){return t.status==='done';}).length;
        totalAll += subTotal;
        doneAll += subDone;

        // 虚拟待办本地勾选进度（仅展示用，不影响进度环）
        var prepVirtDone = prepVirtual.filter(function(v){return v.checked;}).length;
        var constVirtDone = constVirtual.filter(function(v){return v.checked;}).length;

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
          prepTodos: prepTodos.concat(customTodos),
          prepVirtual: prepVirtual,
          prepRef: prepRef,
          constTodos: constTodos,
          constVirtual: constVirtual,
          constRef: constRef,
          subTotal: subTotal,
          subDone: subDone,
          prepVirtDone: prepVirtDone,
          prepVirtTotal: prepVirtual.length,
          constVirtDone: constVirtDone,
          constVirtTotal: constVirtual.length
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
        hasInProgress: subGroups.some(function(g) { return g.isInProgress; })
      });
    });

    var doneRate = totalAll > 0 ? Math.round(doneAll / totalAll * 100) : 0;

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
        var constKey = sg.subId + '_constructions';
        collapsedSections[prepKey] = (prepKey in existingSections) ? existingSections[prepKey] : !sg.isInProgress;
        collapsedSections[constKey] = (constKey in existingSections) ? existingSections[constKey] : !sg.isInProgress;
      });
    });

    this.setData({
      inProgressCards: inProgressCards,
      inProgressTotal: inProgressCards.length,
      stageGroups: groups,
      totalCount: totalAll,
      doneCount: doneAll,
      doneRate: doneRate,
      collapsedStages: collapsedStages,
      collapsedSections: collapsedSections
    });
  },

  // 计算子阶段待办统计
  _calcSubTodoStat: function(allTodos, subId) {
    var stat = { done: 0, total: 0, prepDone: 0, prepTotal: 0 };
    allTodos.forEach(function(t) {
      if (t.type === 'system' && t.sub_stage_id === subId) {
        stat.total++;
        if (t.status === 'done') stat.done++;
        if (t.category === 'next_prepare') {
          stat.prepTotal++;
          if (t.status === 'done') stat.prepDone++;
        }
      }
    });
    return stat;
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
  }
});
