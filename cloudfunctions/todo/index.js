var cloud = require('wx-server-sdk');
var auth = require('./auth.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

// V1.14：查询当前用户的 family_id
async function getUserFamilyId(openid) {
  if (!openid) return '';
  try {
    var res = await db.collection('users').where({ _openid: openid }).limit(1).get();
    if (res.data.length > 0) return res.data[0].family_id || '';
  } catch (e) {}
  return '';
}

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
// V1.14：家庭组共享 - 查询本人+家庭组成员的待办
async function listTodos(openid) {
  try {
    var familyId = await getUserFamilyId(openid);
    var query;
    if (familyId) {
      query = auth.buildFamilyOrOwnerQuery('todos', openid, familyId, _);
    } else {
      query = { _openid: openid };
    }
    var res = await db.collection('todos')
      .where(query)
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
// V1.14：add 时写入 family_id 实现家庭组共享
async function addTodo(openid, data) {
  if (!data || !data.title || !String(data.title).trim()) {
    return { code: 400, message: '待办标题不能为空' };
  }
  try {
    var now = Date.now();
    var familyId = await getUserFamilyId(openid);
    var res = await db.collection('todos').add({
      data: {
        _openid: openid,
        // V1.14：家庭共享字段
        family_id: familyId || '',
        stage_id: data.stage_id || '',
        sub_stage_id: data.sub_stage_id || '',
        stage_name: data.stage_name || '',
        sub_stage_name: data.sub_stage_name || '',
        type: data.type || 'custom',
        title: String(data.title).trim(),
        category: data.category || 'custom',
        prepare_type: data.prepare_type || '',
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
// V1.14：补充家庭组权限校验（原代码无校验，存在越权风险）
async function updateTodo(openid, id, data) {
  if (!id || !data) {
    return { code: 400, message: '参数缺失' };
  }
  try {
    // V1.14：权限校验 - 本人 OR 家庭组成员可修改
    var existingRes = await db.collection('todos').doc(id).get();
    var familyId = await getUserFamilyId(openid);
    var perm = auth.checkPermission(existingRes.data, openid, familyId);
    if (!perm.allowed) {
      return { code: 403, message: '无权修改此待办' };
    }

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
// V1.14：补充家庭组权限校验（原代码无校验，存在越权风险）
async function deleteTodo(openid, id) {
  if (!id) {
    return { code: 400, message: '参数缺失' };
  }
  try {
    // V1.14：权限校验 - 本人 OR 家庭组成员可删除
    var existingRes = await db.collection('todos').doc(id).get();
    var familyId = await getUserFamilyId(openid);
    var perm = auth.checkPermission(existingRes.data, openid, familyId);
    if (!perm.allowed) {
      return { code: 403, message: '无权删除此待办' };
    }
    await db.collection('todos').doc(id).remove();
    return { code: 200, message: '已删除' };
  } catch (e) {
    return { code: 500, message: e.message };
  }
}

// 子阶段开始时从 next_prepare 批量生成系统待办，按 title 去重
// V1.10：只生成 next_prepare（业主行动清单），不再生成 what_to_do（what_to_do 仅在 detail 页只读展示）
// data: { stage_id, sub_stage_id, stage_name, sub_stage_name, next_prepare:[] }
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
    var nextPrepare = data.next_prepare || [];
    // V1.14：拉取 family_id
    var familyId = await getUserFamilyId(openid);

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
      if (!title || existingTitles[title]) return;
      toCreate.push({
        _openid: openid,
        // V1.14：家庭共享字段
        family_id: familyId || '',
        stage_id: data.stage_id || '',
        sub_stage_id: subStageId,
        stage_name: data.stage_name || '',
        sub_stage_name: data.sub_stage_name || '',
        type: 'system',
        title: title,
        category: 'next_prepare',
        prepare_type: prepType,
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
