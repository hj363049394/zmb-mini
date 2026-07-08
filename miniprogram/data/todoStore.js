// 待办系统本地存储+云端同步封装
// 乐观更新策略：本地先更新 → 立即回调 → 云端异步同步 → 失败仅日志不回滚
// 数据模型字段：_id, _openid, stage_id, sub_stage_id, stage_name, sub_stage_name,
//               type('system'|'custom'), title, category('next_prepare'|'custom'),
//               content, priority(0|1), status('pending'|'done'), deadline, created_at, completed_at
// V1.10：category 收缩为 next_prepare/custom（what_to_do 历史数据静默保留但不展示在待办模块）

var STORAGE_KEY = 'todos';
var stagesData = require('./stages.js');

// ============ 本地读写 ============

// 将旧格式 stage_id（如 stage_1）补全为带 type 前缀的全局唯一 id（如 rough_stage_1）
function normalizeTodoStageIds(list) {
  var changed = false;
  if (!list || !list.length) return { list: list, changed: changed };
  var type = wx.getStorageSync('decoration_type') || 'rough';
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    if (t.stage_id) {
      var normalized = stagesData.normalizeStageId(t.stage_id, type);
      if (normalized && normalized !== t.stage_id) {
        t.stage_id = normalized;
        changed = true;
      }
    }
  }
  return { list: list, changed: changed };
}

function getLocalTodos() {
  var saved = wx.getStorageSync(STORAGE_KEY);
  var list = [];
  if (saved) {
    try {
      list = JSON.parse(saved) || [];
    } catch (e) {
      list = [];
    }
  }
  return list;
}

function saveLocalTodos(list) {
  wx.setStorageSync(STORAGE_KEY, JSON.stringify(list || []));
}

// 排序：置顶 priority desc → 未完成在前 status asc → 截止临近在前 deadline asc
function sortTodos(list) {
  return list.slice().sort(function(a, b) {
    if ((a.priority || 0) !== (b.priority || 0)) {
      return (b.priority || 0) - (a.priority || 0);
    }
    var sa = a.status === 'done' ? 1 : 0;
    var sb = b.status === 'done' ? 1 : 0;
    if (sa !== sb) return sa - sb;
    var da = a.deadline || 0;
    var db = b.deadline || 0;
    if (da !== db) {
      if (da === 0) return 1; // 无截止日期排后
      if (db === 0) return -1;
      return da - db;
    }
    return (a.created_at || 0) - (b.created_at || 0);
  });
}

function isCloudReady() {
  var app = getApp();
  return app && app.globalData && app.globalData.openid
    && app.globalData.openid !== 'local_dev_user'
    && app.globalData.cloudAvailable !== false;
}

// ============ 对外方法 ============

// 拉取全部待办（云端优先，本地兜底）
function loadTodos(callback) {
  var that = this;
  callback = callback || function() {};
  var app = getApp();

  if (isCloudReady()) {
    app.callCloudFunction('todo', {
      action: 'list',
      openid: app.globalData.openid
    }).then(function(res) {
      if (res && res.code === 200 && Array.isArray(res.data)) {
        var list = res.data.map(function(item) {
          if (!item.id) item.id = item._id;
          return item;
        });
        var norm = normalizeTodoStageIds(list);
        list = norm.list;
        saveLocalTodos(list);
        callback(sortTodos(list));
      } else {
        var localList = getLocalTodos();
        var localNorm = normalizeTodoStageIds(localList);
        if (localNorm.changed) saveLocalTodos(localNorm.list);
        callback(sortTodos(localNorm.list));
      }
    }).catch(function(err) {
      console.log('云端加载待办失败，使用本地数据', err);
      var localList = getLocalTodos();
      var localNorm = normalizeTodoStageIds(localList);
      if (localNorm.changed) saveLocalTodos(localNorm.list);
      callback(sortTodos(localNorm.list));
    });
  } else {
    var localList = getLocalTodos();
    var localNorm = normalizeTodoStageIds(localList);
    if (localNorm.changed) saveLocalTodos(localNorm.list);
    callback(sortTodos(localNorm.list));
  }
}

// 新增待办（乐观更新：先写本地立即回调，云端异步同步并回写 _id）
function addTodo(data, callback) {
  callback = callback || function() {};
  var app = getApp();
  var now = Date.now();
  var localId = 'todo_local_' + now + '_' + Math.floor(Math.random() * 1000);
  var initStatus = data.status || 'pending';

  var todo = {
    _id: '',
    id: localId,
    stage_id: data.stage_id || '',
    sub_stage_id: data.sub_stage_id || '',
    stage_name: data.stage_name || '',
    sub_stage_name: data.sub_stage_name || '',
    type: data.type || 'custom',
    title: String(data.title || '').trim(),
    category: data.category || 'custom',
    prepare_type: data.prepare_type || '',
    content: data.content || '',
    priority: typeof data.priority === 'number' ? data.priority : 0,
    status: initStatus,
    deadline: data.deadline || 0,
    created_at: now,
    // 直接以 done 创建时补 completed_at，确保今日完成统计联动
    completed_at: initStatus === 'done' ? now : 0
  };

  // 写入本地
  var list = getLocalTodos();
  list.push(todo);
  saveLocalTodos(list);

  if (isCloudReady()) {
    var payload = Object.assign({}, todo);
    delete payload.id;
    delete payload._id;
    app.callCloudFunction('todo', {
      action: 'add',
      openid: app.globalData.openid,
      data: payload
    }).then(function(res) {
      if (res && res.code === 200 && res.data && res.data._id) {
        // 回写 _id（同步更新返回对象与本地存储，保证调用方拿到的 id 可用于后续 update）
        var all = getLocalTodos();
        for (var i = 0; i < all.length; i++) {
          if (all[i].id === localId) {
            all[i]._id = res.data._id;
            all[i].id = res.data._id;
            break;
          }
        }
        saveLocalTodos(all);
        todo._id = res.data._id;
        todo.id = res.data._id;
      }
      callback({ ok: true, todo: todo, cloudId: res && res.data && res.data._id });
    }).catch(function(err) {
      console.log('云端新增待办失败（本地已保存）', err);
      callback({ ok: true, todo: todo, cloudError: err });
    });
  } else {
    callback({ ok: true, todo: todo });
  }
  return todo;
}

// 更新待办（乐观更新）
function updateTodo(id, data, callback) {
  callback = callback || function() {};
  var app = getApp();

  // 本地立即更新
  var list = getLocalTodos();
  var target = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id || list[i]._id === id) {
      target = list[i];
      if (typeof data.title === 'string') list[i].title = data.title.trim();
      if (typeof data.content === 'string') list[i].content = data.content;
      if (typeof data.priority === 'number') list[i].priority = data.priority;
      if (data.deadline !== undefined) list[i].deadline = data.deadline || 0;
      if (typeof data.stage_id === 'string') list[i].stage_id = data.stage_id;
      if (typeof data.sub_stage_id === 'string') list[i].sub_stage_id = data.sub_stage_id;
      if (typeof data.stage_name === 'string') list[i].stage_name = data.stage_name;
      if (typeof data.sub_stage_name === 'string') list[i].sub_stage_name = data.sub_stage_name;
      if (data.status === 'done') {
        list[i].status = 'done';
        list[i].completed_at = Date.now();
      } else if (data.status === 'pending') {
        list[i].status = 'pending';
        list[i].completed_at = 0;
      }
      break;
    }
  }
  saveLocalTodos(list);

  // 云端异步同步（需有 _id）
  var cloudId = target && target._id;
  if (isCloudReady() && cloudId) {
    app.callCloudFunction('todo', {
      action: 'update',
      openid: app.globalData.openid,
      id: cloudId,
      data: data
    }).then(function(res) {
      callback({ ok: true, res: res });
    }).catch(function(err) {
      console.log('云端更新待办失败（本地已更新）', err);
      callback({ ok: true, cloudError: err });
    });
  } else {
    callback({ ok: true });
  }
}

// 删除待办（乐观更新）
function deleteTodo(id, callback) {
  callback = callback || function() {};
  var app = getApp();

  var list = getLocalTodos();
  var target = null;
  var remain = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id || list[i]._id === id) {
      target = list[i];
    } else {
      remain.push(list[i]);
    }
  }
  saveLocalTodos(remain);

  var cloudId = target && target._id;
  if (isCloudReady() && cloudId) {
    app.callCloudFunction('todo', {
      action: 'delete',
      openid: app.globalData.openid,
      id: cloudId
    }).then(function(res) {
      callback({ ok: true, res: res });
    }).catch(function(err) {
      console.log('云端删除待办失败（本地已删除）', err);
      callback({ ok: true, cloudError: err });
    });
  } else {
    callback({ ok: true });
  }
}

// 子阶段开始时生成系统待办（仅云端，完成后合并本地）
// V1.10：只生成 next_prepare（业主行动清单），不再生成 what_to_do
function generateSystemTodos(data, callback) {
  callback = callback || function() {};
  var app = getApp();

  if (!isCloudReady()) {
    // 本地模式：直接在本地按去重逻辑生成
    var localList = getLocalTodos();
    var existMap = {};
    localList.forEach(function(t) {
      if (t.sub_stage_id === data.sub_stage_id && t.type === 'system') {
        existMap[t.title] = true;
      }
    });
    var now = Date.now();
    var nextPrepare = data.next_prepare || [];
    var created = 0;
    nextPrepare.forEach(function(item) {
      // V1.11：兼容 next_prepare 为对象 {text,type} 或纯字符串
      var prepType = '';
      var title = '';
      if (item && typeof item === 'object') {
        title = String(item.text || '').trim();
        prepType = item.type || '';
      } else {
        title = String(item).trim();
      }
      if (!title || existMap[title]) return;
      localList.push({
        _id: '', id: 'todo_local_' + now + '_' + created,
        stage_id: data.stage_id || '', sub_stage_id: data.sub_stage_id,
        stage_name: data.stage_name || '', sub_stage_name: data.sub_stage_name || '',
        type: 'system', title: title, category: 'next_prepare', prepare_type: prepType, content: '',
        priority: 0, status: 'pending', deadline: 0,
        created_at: now, completed_at: 0
      });
      existMap[title] = true; created++;
    });
    saveLocalTodos(localList);
    callback({ ok: true, created: created });
    return;
  }

  app.callCloudFunction('todo', {
    action: 'generate',
    openid: app.globalData.openid,
    data: {
      stage_id: data.stage_id || '',
      sub_stage_id: data.sub_stage_id,
      stage_name: data.stage_name || '',
      sub_stage_name: data.sub_stage_name || '',
      next_prepare: data.next_prepare || []
    }
  }).then(function(res) {
    if (res && res.code === 200) {
      // 拉取最新云端数据合并本地
      loadTodos(function(list) {
        callback({ ok: true, created: (res.data && res.data.created) || 0, list: list });
      });
    } else {
      callback({ ok: false, message: res && res.message });
    }
  }).catch(function(err) {
    console.log('云端生成系统待办失败', err);
    callback({ ok: false, cloudError: err });
  });
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  loadTodos: loadTodos,
  addTodo: addTodo,
  updateTodo: updateTodo,
  deleteTodo: deleteTodo,
  generateSystemTodos: generateSystemTodos,
  sortTodos: sortTodos,
  getLocalTodos: getLocalTodos,
  normalizeTodoStageIds: normalizeTodoStageIds
};
