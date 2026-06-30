var stagesData = require('../../data/stages.js');
var todoStore = require('../../data/todoStore.js');

Page({
  data: {
    // 阶段筛选 tabs（全部 + 各阶段）
    stageFilters: [],
    stageOptions: [],   // 表单中使用的阶段选项
    currentFilter: 'all',
    // 列表
    allTodos: [],
    stageGroups: [],    // 按阶段分组：[{ stage_id, stage_name, prepares:[], constructions:[], doneCount, totalCount }]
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
    this.loadTodos();
  },

  // 加载并按阶段分组渲染
  loadTodos: function() {
    var that = this;
    todoStore.loadTodos(function(list) {
      if (that._isUnloaded) return;
      list = list || [];
      that.setData({ allTodos: list });
      that._renderList();
    });
  },

  // 按阶段分组渲染，每个阶段内分「我的准备」(next_prepare) + 「施工进度」(what_to_do) 两区
  _renderList: function() {
    var filter = this.data.currentFilter;
    var all = this.data.allTodos;
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    var that = this;
    // 补充展示字段
    var enriched = all.map(function(t) {
      return Object.assign({}, t, {
        id: t.id || t._id,
        deadlineText: that._formatDeadline(t.deadline),
        urgent: that._isUrgent(t.deadline)
      });
    });

    // 按阶段分组
    var groups = [];
    var totalAll = 0;
    var doneAll = 0;
    stages.forEach(function(stage) {
      if (filter !== 'all' && filter !== stage.id) return;
      var stageTodos = enriched.filter(function(t) {
        return t.stage_id === stage.id;
      });

      // 阶段内排序：置顶 > 未完成 > 已完成
      function sortTodos(arr) {
        var pinned = [];
        var pending = [];
        var done = [];
        arr.forEach(function(t) {
          if (t.status === 'done') done.push(t);
          else if (t.priority === 1) pinned.push(t);
          else pending.push(t);
        });
        return pinned.concat(pending).concat(done);
      }

      // 分两类：我的准备（业主做） + 施工进度（师傅做）
      var prepares = sortTodos(stageTodos.filter(function(t) {
        return t.category === 'next_prepare';
      }));
      var constructions = sortTodos(stageTodos.filter(function(t) {
        return t.category === 'what_to_do';
      }));
      // 自定义待办归入"我的准备"（业主自定义的事项）
      var customs = sortTodos(stageTodos.filter(function(t) {
        return t.type === 'custom';
      }));
      prepares = prepares.concat(customs);

      if (prepares.length === 0 && constructions.length === 0) return;

      var stageDone = stageTodos.filter(function(t) { return t.status === 'done'; }).length;
      var stageTotal = stageTodos.length;
      totalAll += stageTotal;
      doneAll += stageDone;

      groups.push({
        key: stage.id,
        stage_id: stage.id,
        stage_name: stage.name,
        prepares: prepares,
        constructions: constructions,
        doneCount: stageDone,
        totalCount: stageTotal
      });
    });

    var doneRate = totalAll > 0 ? Math.round(doneAll / totalAll * 100) : 0;

    this.setData({
      stageGroups: groups,
      totalCount: totalAll,
      doneCount: doneAll,
      doneRate: doneRate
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
    // 乐观更新本地数据
    var all = this.data.allTodos.map(function(t) {
      var tid = t.id || t._id;
      if (tid === id) {
        var nt = Object.assign({}, t);
        nt.status = newStatus;
        nt.completed_at = newStatus === 'done' ? Date.now() : 0;
        return nt;
      }
      return t;
    });
    this.setData({ allTodos: all });
    this._renderList();
    todoStore.updateTodo(id, { status: newStatus }, function() {});
  },

  // 长按 → 操作菜单
  onLongPress: function(e) {
    var id = e.currentTarget.dataset.id;
    var status = e.currentTarget.dataset.status;
    if (!id) return;
    // 找到该项
    var target = null;
    for (var i = 0; i < this.data.allTodos.length; i++) {
      if ((this.data.allTodos[i].id || this.data.allTodos[i]._id) === id) {
        target = this.data.allTodos[i];
        break;
      }
    }
    if (!target) return;
    var that = this;
    var isPinned = target.priority === 1;
    var isDone = status === 'done';
    var items = [];
    if (!isDone) items.push(isPinned ? '取消置顶' : '置顶');
    items.push('编辑');
    items.push('删除');

    wx.showActionSheet({
      itemList: items,
      success: function(res) {
        var choice = items[res.tapIndex];
        if (choice === '置顶' || choice === '取消置顶') {
          that._togglePin(id, !isPinned);
        } else if (choice === '编辑') {
          that._openEditForm(target);
        } else if (choice === '删除') {
          that._confirmDelete(id);
        }
      }
    });
  },

  _togglePin: function(id, pin) {
    var priority = pin ? 1 : 0;
    var all = this.data.allTodos.map(function(t) {
      var tid = t.id || t._id;
      if (tid === id) {
        var nt = Object.assign({}, t);
        nt.priority = priority;
        return nt;
      }
      return t;
    });
    this.setData({ allTodos: all });
    this._renderList();
    todoStore.updateTodo(id, { priority: priority }, function() {});
    wx.showToast({ title: pin ? '已置顶' : '已取消置顶', icon: 'none' });
  },

  _confirmDelete: function(id) {
    var that = this;
    wx.showModal({
      title: '删除待办',
      content: '确定删除该待办事项吗？',
      confirmColor: '#DC2626',
      success: function(res) {
        if (res.confirm) {
          var all = that.data.allTodos.filter(function(t) {
            return (t.id || t._id) !== id;
          });
          that.setData({ allTodos: all });
          that._renderList();
          todoStore.deleteTodo(id, function() {});
          wx.showToast({ title: '已删除', icon: 'none' });
        }
      }
    });
  },

  // ============ 表单 ============

  openAddForm: function() {
    this.setData({
      formVisible: true,
      editingId: '',
      formData: {
        title: '',
        content: '',
        stage_id: '',
        stage_name: '',
        deadlineStr: ''
      }
    });
  },

  _openEditForm: function(todo) {
    var deadlineStr = '';
    if (todo.deadline) {
      var d = new Date(todo.deadline);
      deadlineStr = d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
    }
    this.setData({
      formVisible: true,
      editingId: todo.id || todo._id,
      formData: {
        title: todo.title || '',
        content: todo.content || '',
        stage_id: todo.stage_id || '',
        stage_name: todo.stage_name || '',
        deadlineStr: deadlineStr
      }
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

  onSelectStage: function(e) {
    var stageId = e.currentTarget.dataset.stageId;
    var stageName = e.currentTarget.dataset.stageName;
    this.setData({
      'formData.stage_id': stageId,
      'formData.stage_name': stageName
    });
  },

  onDeadlineChange: function(e) {
    this.setData({ 'formData.deadlineStr': e.detail.value });
  },

  clearDeadline: function() {
    this.setData({ 'formData.deadlineStr': '' });
  },

  submitForm: function() {
    var fd = this.data.formData;
    var title = (fd.title || '').trim();
    if (!title) {
      wx.showToast({ title: '请输入标题', icon: 'none' });
      return;
    }
    // 截止日期转时间戳
    var deadline = 0;
    if (fd.deadlineStr) {
      deadline = new Date(fd.deadlineStr + 'T00:00:00').getTime();
    }

    var that = this;
    if (this.data.editingId) {
      // 编辑
      var updateData = {
        title: title,
        content: fd.content,
        stage_id: fd.stage_id,
        stage_name: fd.stage_name,
        deadline: deadline
      };
      // 本地乐观更新
      var all = this.data.allTodos.map(function(t) {
        var tid = t.id || t._id;
        if (tid === that.data.editingId) {
          return Object.assign({}, t, updateData);
        }
        return t;
      });
      this.setData({ allTodos: all, formVisible: false });
      this._renderList();
      todoStore.updateTodo(this.data.editingId, updateData, function() {});
      wx.showToast({ title: '已保存', icon: 'success' });
    } else {
      // 新增
      var newTodo = todoStore.addTodo({
        title: title,
        content: fd.content,
        stage_id: fd.stage_id,
        stage_name: fd.stage_name,
        type: 'custom',
        category: 'custom',
        deadline: deadline,
        priority: 0,
        status: 'pending'
      }, function() {});
      // 插入本地列表顶部
      var allList = that.data.allTodos.slice();
      allList.unshift(newTodo);
      that.setData({ allTodos: allList, formVisible: false });
      that._renderList();
      wx.showToast({ title: '已添加', icon: 'success' });
    }
  },

  // ============ 工具 ============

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

  onUnload: function() {
    this._isUnloaded = true;
  }
});
