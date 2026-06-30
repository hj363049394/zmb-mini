var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

exports.main = async (event, context) => {
  var openid = event.openid || (cloud.getWXContext && cloud.getWXContext().OPENID);
  if (!openid) {
    return { code: 401, message: '未获取到用户身份' };
  }
  switch (event.action) {
    case 'list':
      return await listTodos(openid);
    case 'add':
      return await addTodo(openid, event.data);
    case 'update':
      return await updateTodo(openid, event.id, event.data);
    case 'delete':
      return await deleteTodo(openid, event.id);
    case 'generate':
      return await generateTodos(openid, event.data);
    default:
      return { code: 400, message: '未知操作' };
  }
};

// 拉取用户全部待办：按 priority desc → status asc → deadline asc 排序
async function listTodos(openid) {
  try {
    var res = await db.collection('todos')
      .where({ _openid: openid })
      .orderBy('priority', 'desc')
      .orderBy('status', 'asc')
      .orderBy('deadline', 'asc')
      .get();
    return { code: 200, data: res.data };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 新增待办（系统/自定义）
async function addTodo(openid, data) {
  if (!data || !data.title || !String(data.title).trim()) {
    return { code: 400, message: '待办标题不能为空' };
  }
  try {
    var now = Date.now();
    var res = await db.collection('todos').add({
      data: {
        _openid: openid,
        stage_id: data.stage_id || '',
        sub_stage_id: data.sub_stage_id || '',
        stage_name: data.stage_name || '',
        sub_stage_name: data.sub_stage_name || '',
        type: data.type || 'custom',
        title: String(data.title).trim(),
        category: data.category || 'custom',
        content: data.content || '',
        priority: typeof data.priority === 'number' ? data.priority : 0,
        status: data.status || 'pending',
        deadline: data.deadline || 0,
        created_at: now,
        completed_at: 0
      }
    });
    return { code: 200, data: { _id: res._id } };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 更新待办：状态/优先级/截止日期/标题/内容
async function updateTodo(openid, id, data) {
  if (!id || !data) {
    return { code: 400, message: '参数缺失' };
  }
  try {
    var updateData = {};
    if (typeof data.title === 'string') updateData.title = data.title.trim();
    if (typeof data.content === 'string') updateData.content = data.content;
    if (typeof data.priority === 'number') updateData.priority = data.priority;
    if (data.deadline !== undefined) updateData.deadline = data.deadline || 0;
    if (typeof data.stage_id === 'string') updateData.stage_id = data.stage_id;
    if (typeof data.sub_stage_id === 'string') updateData.sub_stage_id = data.sub_stage_id;
    if (typeof data.stage_name === 'string') updateData.stage_name = data.stage_name;
    if (typeof data.sub_stage_name === 'string') updateData.sub_stage_name = data.sub_stage_name;
    // 状态变更：done 时写 completed_at，回退到 pending 时清空
    if (data.status === 'done') {
      updateData.status = 'done';
      updateData.completed_at = Date.now();
    } else if (data.status === 'pending') {
      updateData.status = 'pending';
      updateData.completed_at = 0;
    }
    await db.collection('todos').doc(id).update({ data: updateData });
    return { code: 200, message: '已更新' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 删除待办
async function deleteTodo(openid, id) {
  if (!id) {
    return { code: 400, message: '参数缺失' };
  }
  try {
    await db.collection('todos').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 子阶段开始时从 what_to_do / next_prepare 批量生成系统待办，按 title 去重
// data: { stage_id, sub_stage_id, stage_name, sub_stage_name, what_to_do:[], next_prepare:[] }
async function generateTodos(openid, data) {
  if (!data || !data.sub_stage_id) {
    return { code: 400, message: '参数缺失' };
  }
  try {
    var subStageId = data.sub_stage_id;
    // 拉取该子阶段已存在的系统待办标题，用于去重
    var existing = await db.collection('todos')
      .where({
        _openid: openid,
        sub_stage_id: subStageId,
        type: 'system'
      })
      .field({ title: true })
      .get();
    var existingTitles = {};
    (existing.data || []).forEach(function(item) {
      existingTitles[item.title] = true;
    });

    var now = Date.now();
    var toCreate = [];
    var whatToDo = data.what_to_do || [];
    var nextPrepare = data.next_prepare || [];

    whatToDo.forEach(function(item) {
      var title = String(item).trim();
      if (!title || existingTitles[title]) return;
      toCreate.push({
        _openid: openid,
        stage_id: data.stage_id || '',
        sub_stage_id: subStageId,
        stage_name: data.stage_name || '',
        sub_stage_name: data.sub_stage_name || '',
        type: 'system',
        title: title,
        category: 'what_to_do',
        content: '',
        priority: 0,
        status: 'pending',
        deadline: 0,
        created_at: now,
        completed_at: 0
      });
      existingTitles[title] = true;
    });
    nextPrepare.forEach(function(item) {
      var title = String(item).trim();
      if (!title || existingTitles[title]) return;
      toCreate.push({
        _openid: openid,
        stage_id: data.stage_id || '',
        sub_stage_id: subStageId,
        stage_name: data.stage_name || '',
        sub_stage_name: data.sub_stage_name || '',
        type: 'system',
        title: title,
        category: 'next_prepare',
        content: '',
        priority: 0,
        status: 'pending',
        deadline: 0,
        created_at: now,
        completed_at: 0
      });
      existingTitles[title] = true;
    });

    if (toCreate.length === 0) {
      return { code: 200, data: { created: 0, message: '无新增待办（已存在）' } };
    }

    // 批量写入（云数据库单次 add 仅支持单条，循环写入）
    var createdIds = [];
    for (var i = 0; i < toCreate.length; i++) {
      try {
        var r = await db.collection('todos').add({ data: toCreate[i] });
        if (r && r._id) createdIds.push(r._id);
      } catch (err) {
        // 单条失败不影响其余
      }
    }
    return { code: 200, data: { created: createdIds.length, ids: createdIds } };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}
