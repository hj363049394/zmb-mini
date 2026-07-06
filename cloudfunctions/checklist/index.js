const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 确保集合存在（不存在则创建），解决 DATABASE_COLLECTION_NOT_EXIST 错误
async function ensureCollection(name) {
  try {
    await db.collection(name).count();
  } catch (e) {
    if (e.errCode === -502005 || (e.message && e.message.indexOf('NOT_EXIST') > -1)) {
      try { await db.createCollection(name); } catch (c) {}
    }
  }
}

// 获取真实 openid：优先 event 传入，缺失时从云函数上下文取（防伪造）
function resolveOpenid(event) {
  if (event.openid && event.openid !== 'local_dev_user') return event.openid;
  try {
    var ctx = cloud.getWXContext();
    return ctx.OPENID || '';
  } catch (e) {
    return '';
  }
}

// 构建 type 查询条件（向后兼容：无 type 的旧记录按 rough 处理）
// rough 类型同时匹配 type 缺失/空/为 'rough' 的记录；其它类型精确匹配
function typeWhere(type) {
  if (type === 'rough') {
    return _.or([{ type: 'rough' }, { type: _.exists(false) }, { type: '' }, { type: null }]);
  }
  return { type: type };
}

exports.main = async (event, context) => {
  switch (event.type) {
    case "getList":
      return await getList(event);
    case "saveResult":
      return await saveResult(resolveOpenid(event), event);
    case "generateReport":
      return await generateReport(resolveOpenid(event), event);
    case "getReport":
      return await getReport(resolveOpenid(event), event);
    case "resetData":
      return await resetData(resolveOpenid(event));
    // checklistResults（按工种分组，含图片）
    case "saveChecklistResults":
      return await saveChecklistResults(event);
    case "getChecklistResults":
      return await getChecklistResults(event);
    case "listAllChecklistResults":
      return await listAllChecklistResults(event);
    // checklistCustom（按工种分组，不含图片）
    case "saveChecklistCustom":
      return await saveChecklistCustom(event);
    case "getChecklistCustom":
      return await getChecklistCustom(event);
    case "listAllChecklistCustom":
      return await listAllChecklistCustom(event);
    // latestReport（标量，含图片+完整快照）
    case "saveLatestReport":
      return await saveLatestReport(event);
    case "getLatestReport":
      return await getLatestReport(event);
    case "listAllLatestReport":
      return await listAllLatestReport(event);
    // checkResults（汇总，不含图片）
    case "saveCheckResults":
      return await saveCheckResults(event);
    case "getCheckResults":
      return await getCheckResults(event);
    case "listAllCheckResults":
      return await listAllCheckResults(event);
    default:
      return { code: -1, msg: "未知操作" };
  }
};

async function getList(event) {
  return { code: 0, trade: event.trade };
}

async function saveResult(openid, event) {
  try {
    const { trade, checked_ids, unchecked_ids, uncertain_ids } = event;
    const existing = await db.collection("checklist_results")
      .where({ openid, trade })
      .get();
    const data = {
      openid,
      trade,
      checked_ids: checked_ids || [],
      unchecked_ids: unchecked_ids || [],
      uncertain_ids: uncertain_ids || [],
      updated_at: db.serverDate(),
    };
    if (existing.data.length > 0) {
      await db.collection("checklist_results")
        .doc(existing.data[0]._id)
        .update({ data });
    } else {
      data.created_at = db.serverDate();
      await db.collection("checklist_results").add({ data });
    }
    return { code: 0, msg: "保存成功" };
  } catch (e) {
    return { code: -1, msg: "保存失败", err: e };
  }
}

async function resetData(openid) {
  // 重置所有验收相关集合（checklist_results / checklist_custom / latest_reports / check_results）
  var collections = ['checklist_results', 'checklist_custom', 'latest_reports', 'check_results'];
  for (var c = 0; c < collections.length; c++) {
    try {
      await ensureCollection(collections[c]);
      var res = await db.collection(collections[c]).where({ openid }).get();
      for (var i = 0; i < res.data.length; i++) {
        await db.collection(collections[c]).doc(res.data[i]._id).remove();
      }
    } catch (e) {
      if (e.errCode === -502005) continue;
      console.log('[resetData] 清空 ' + collections[c] + ' 失败:', e.message);
    }
  }
  return { code: 0, msg: "重置成功" };
}

async function generateReport(openid, event) {
  try {
    const { trade, check_mode, summary, problem_items, items_snapshot } = event;
    const reportData = {
      openid,
      trade,
      check_mode,
      report_date: new Date().toISOString().slice(0, 10),
      summary: summary || { passed: 0, problem: 0, uncertain: 0, total: 0, pass_rate: 0 },
      problem_items: problem_items || [],
      ai_analysis: null,
      poster_fileid: null,
      created_at: db.serverDate(),
      updated_at: db.serverDate()
    };

    const res = await db.collection("inspection_reports").add({ data: reportData });
    return { code: 0, msg: "报告生成成功", report_id: res._id };
  } catch (e) {
    return { code: -1, msg: "报告生成失败", err: e };
  }
}

async function getReport(openid, event) {
  try {
    const { trade } = event;
    const res = await db.collection("inspection_reports")
      .where({ openid, trade })
      .orderBy("created_at", "desc")
      .limit(1)
      .get();

    if (res.data && res.data.length > 0) {
      return { code: 0, data: res.data[0] };
    } else {
      return { code: -1, msg: "暂无验收报告" };
    }
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: "暂无验收报告" };
    return { code: -1, msg: "获取报告失败", err: e };
  }
}

// ============ checklistResults（按工种分组，含图片）============
// 集合：checklist_results，三元组 {openid, type, trade} 唯一标识
// 字段：results, problemPhotos, problemRemarks
async function saveChecklistResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  // 注意：event.type 是 action 分发字段（'saveChecklistResults'），装修类型用 decorationType 传入
  var type = event.decorationType || 'rough';
  var { trade, results, problemPhotos, problemRemarks } = event;
  if (!trade) return { code: -1, msg: '需提供 trade' };
  try {
    await ensureCollection('checklist_results');
    var existing = await db.collection('checklist_results')
      .where(_.and([{ openid: openid }, { trade: trade }, typeWhere(type)]))
      .get();
    var data = {
      openid: openid,
      type: type,
      trade: trade,
      results: results || {},
      problemPhotos: problemPhotos || {},
      problemRemarks: problemRemarks || {},
      updated_at: db.serverDate()
    };
    if (existing.data.length > 0) {
      await db.collection('checklist_results').doc(existing.data[0]._id).update({ data: data });
    } else {
      data.created_at = db.serverDate();
      await db.collection('checklist_results').add({ data: data });
    }
    return { code: 0, msg: '保存成功' };
  } catch (e) {
    return { code: -1, msg: '保存失败', err: e };
  }
}

async function getChecklistResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  var { trade } = event;
  if (!trade) return { code: -1, msg: '需提供 trade' };
  try {
    await ensureCollection('checklist_results');
    var res = await db.collection('checklist_results')
      .where(_.and([{ openid: openid }, { trade: trade }, typeWhere(type)]))
      .limit(1)
      .get();
    if (res.data && res.data.length > 0) {
      var doc = res.data[0];
      return {
        code: 0,
        data: {
          type: doc.type || 'rough',
          trade: doc.trade,
          results: doc.results || {},
          problemPhotos: doc.problemPhotos || {},
          problemRemarks: doc.problemRemarks || {}
        }
      };
    }
    return { code: -1, msg: '暂无数据' };
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: '暂无数据' };
    return { code: -1, msg: '获取失败', err: e };
  }
}

// 列出当前用户所有 type 的所有 trade 的 checklistResults（用于本地缓存同步）
async function listAllChecklistResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  try {
    await ensureCollection('checklist_results');
    var res = await db.collection('checklist_results')
      .where({ openid: openid })
      .limit(100)
      .get();
    var list = [];
    for (var i = 0; i < res.data.length; i++) {
      var doc = res.data[i];
      // 仅返回含 results 字段的新架构记录（排除旧 saveResult 记录，其无 results）
      if (doc.results === undefined) continue;
      list.push({
        type: doc.type || 'rough',
        trade: doc.trade,
        results: doc.results || {},
        problemPhotos: doc.problemPhotos || {},
        problemRemarks: doc.problemRemarks || {}
      });
    }
    return { code: 0, data: list };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, data: [] };
    return { code: -1, msg: '获取失败', err: e };
  }
}

// ============ checklistCustom（按工种分组，不含图片）============
// 集合：checklist_custom，三元组 {openid, type, trade} 唯一标识
// 字段：items（数组 [{id, name, priority}, ...]）
async function saveChecklistCustom(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  var { trade, items } = event;
  if (!trade) return { code: -1, msg: '需提供 trade' };
  try {
    await ensureCollection('checklist_custom');
    var existing = await db.collection('checklist_custom')
      .where({ openid: openid, type: type, trade: trade })
      .get();
    var data = {
      openid: openid,
      type: type,
      trade: trade,
      items: items || [],
      updated_at: db.serverDate()
    };
    if (existing.data.length > 0) {
      await db.collection('checklist_custom').doc(existing.data[0]._id).update({ data: data });
    } else {
      data.created_at = db.serverDate();
      await db.collection('checklist_custom').add({ data: data });
    }
    return { code: 0, msg: '保存成功' };
  } catch (e) {
    return { code: -1, msg: '保存失败', err: e };
  }
}

async function getChecklistCustom(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  var { trade } = event;
  if (!trade) return { code: -1, msg: '需提供 trade' };
  try {
    await ensureCollection('checklist_custom');
    var res = await db.collection('checklist_custom')
      .where({ openid: openid, type: type, trade: trade })
      .limit(1)
      .get();
    if (res.data && res.data.length > 0) {
      var doc = res.data[0];
      return {
        code: 0,
        data: {
          type: doc.type || 'rough',
          trade: doc.trade,
          items: doc.items || []
        }
      };
    }
    return { code: -1, msg: '暂无数据' };
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: '暂无数据' };
    return { code: -1, msg: '获取失败', err: e };
  }
}

async function listAllChecklistCustom(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  try {
    await ensureCollection('checklist_custom');
    var res = await db.collection('checklist_custom')
      .where({ openid: openid })
      .limit(100)
      .get();
    var list = [];
    for (var i = 0; i < res.data.length; i++) {
      var doc = res.data[i];
      list.push({
        type: doc.type || 'rough',
        trade: doc.trade,
        items: doc.items || []
      });
    }
    return { code: 0, data: list };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, data: [] };
    return { code: -1, msg: '获取失败', err: e };
  }
}

// ============ latestReport（标量，含图片+完整快照）============
// 集合：latest_reports，二元组 {openid, type} 唯一标识
// 字段：trade, check_mode, summary, results, problemPhotos, problemRemarks, items, report_date
async function saveLatestReport(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  var { reportData } = event;
  if (!reportData) return { code: -1, msg: '需提供 reportData' };
  try {
    await ensureCollection('latest_reports');
    var existing = await db.collection('latest_reports')
      .where({ openid: openid, type: type })
      .get();
    var data = {
      openid: openid,
      type: type,
      trade: reportData.trade || '',
      check_mode: reportData.check_mode || '',
      summary: reportData.summary || {},
      results: reportData.results || {},
      problemPhotos: reportData.problemPhotos || {},
      problemRemarks: reportData.problemRemarks || {},
      items: reportData.items || [],
      report_date: reportData.report_date || '',
      updated_at: db.serverDate()
    };
    if (existing.data.length > 0) {
      await db.collection('latest_reports').doc(existing.data[0]._id).update({ data: data });
    } else {
      data.created_at = db.serverDate();
      await db.collection('latest_reports').add({ data: data });
    }
    return { code: 0, msg: '保存成功' };
  } catch (e) {
    return { code: -1, msg: '保存失败', err: e };
  }
}

async function getLatestReport(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  try {
    await ensureCollection('latest_reports');
    var res = await db.collection('latest_reports')
      .where({ openid: openid, type: type })
      .limit(1)
      .get();
    if (res.data && res.data.length > 0) {
      var doc = res.data[0];
      return {
        code: 0,
        data: {
          type: doc.type || 'rough',
          trade: doc.trade || '',
          check_mode: doc.check_mode || '',
          summary: doc.summary || {},
          results: doc.results || {},
          problemPhotos: doc.problemPhotos || {},
          problemRemarks: doc.problemRemarks || {},
          items: doc.items || [],
          report_date: doc.report_date || ''
        }
      };
    }
    return { code: -1, msg: '暂无数据' };
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: '暂无数据' };
    return { code: -1, msg: '获取失败', err: e };
  }
}

async function listAllLatestReport(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  try {
    await ensureCollection('latest_reports');
    var res = await db.collection('latest_reports')
      .where({ openid: openid })
      .limit(100)
      .get();
    var list = [];
    for (var i = 0; i < res.data.length; i++) {
      var doc = res.data[i];
      list.push({
        type: doc.type || 'rough',
        trade: doc.trade || '',
        check_mode: doc.check_mode || '',
        summary: doc.summary || {},
        results: doc.results || {},
        problemPhotos: doc.problemPhotos || {},
        problemRemarks: doc.problemRemarks || {},
        items: doc.items || [],
        report_date: doc.report_date || ''
      });
    }
    return { code: 0, data: list };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, data: [] };
    return { code: -1, msg: '获取失败', err: e };
  }
}

// ============ checkResults（汇总，不含图片）============
// 集合：check_results，二元组 {openid, type} 唯一标识
// 字段：results（对象 { "水电": {trade, uncheckedCount, ...}, ... }）
async function saveCheckResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  var { results } = event;
  try {
    await ensureCollection('check_results');
    var existing = await db.collection('check_results')
      .where({ openid: openid, type: type })
      .get();
    var data = {
      openid: openid,
      type: type,
      results: results || {},
      updated_at: db.serverDate()
    };
    if (existing.data.length > 0) {
      await db.collection('check_results').doc(existing.data[0]._id).update({ data: data });
    } else {
      data.created_at = db.serverDate();
      await db.collection('check_results').add({ data: data });
    }
    return { code: 0, msg: '保存成功' };
  } catch (e) {
    return { code: -1, msg: '保存失败', err: e };
  }
}

async function getCheckResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  var type = event.decorationType || 'rough';
  try {
    await ensureCollection('check_results');
    var res = await db.collection('check_results')
      .where({ openid: openid, type: type })
      .limit(1)
      .get();
    if (res.data && res.data.length > 0) {
      var doc = res.data[0];
      return {
        code: 0,
        data: {
          type: doc.type || 'rough',
          results: doc.results || {}
        }
      };
    }
    return { code: -1, msg: '暂无数据' };
  } catch (e) {
    if (e.errCode === -502005) return { code: -1, msg: '暂无数据' };
    return { code: -1, msg: '获取失败', err: e };
  }
}

async function listAllCheckResults(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: -1, msg: '未获取到用户身份' };
  try {
    await ensureCollection('check_results');
    var res = await db.collection('check_results')
      .where({ openid: openid })
      .limit(100)
      .get();
    var list = [];
    for (var i = 0; i < res.data.length; i++) {
      var doc = res.data[i];
      list.push({
        type: doc.type || 'rough',
        results: doc.results || {}
      });
    }
    return { code: 0, data: list };
  } catch (e) {
    if (e.errCode === -502005) return { code: 0, data: [] };
    return { code: -1, msg: '获取失败', err: e };
  }
}
