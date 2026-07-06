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
    await ensureCollection('inspection_reports');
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
  await migrateFromUserData(openid);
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
  await migrateFromUserData(openid);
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
  await migrateFromUserData(openid);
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
  await migrateFromUserData(openid);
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

// ============ 一次性迁移：从 user_data 历史字段迁移到独立集合 ============
// 背景：checklist 4 类数据（checklistResults/checklistCustom/latestReport/checkResults）
//       历史上存在 user_data.typeData.{type} 里，方案扩展后剥离到独立集合。
//       但 sync pullAll/pushAll 会剥离 user_data 里的这些字段，独立集合若无数据则丢失。
//       本函数在 listAll 时一次性迁移清理，避免数据丢失。
// 触发时机：4 个 listAll 函数开头（迁移后再 list）
// 逻辑：
//   1. 查 user_data.typeData.* 是否有 4 类历史字段
//   2. 对每条数据，检查独立集合是否已有 (type+trade) 或 (type) 副本
//   3. 没有副本的，add 到对应集合（带 openid）
//   4. 全部成功后，从 user_data 删除这些字段（用 _.remove()）
// 安全性：迁移失败时不删除 user_data 数据，下次 listAll 时重试
// 幂等性：迁移后 user_data 里没有这些字段，下次 listAll 不再触发
async function migrateFromUserData(openid) {
  try {
    var userDataRes = await db.collection('user_data').where({ _openid: openid }).limit(1).get();
    if (!userDataRes.data || userDataRes.data.length === 0) return;
    var userDataDoc = userDataRes.data[0];
    if (!userDataDoc.typeData) return;

    var types = Object.keys(userDataDoc.typeData);
    var typesWithChecklistResults = [];
    var typesWithChecklistCustom = [];
    var typesWithLatestReport = [];
    var typesWithCheckResults = [];

    // 收集 user_data 里含历史字段的 type
    for (var i = 0; i < types.length; i++) {
      var td = userDataDoc.typeData[types[i]];
      if (!td) continue;
      if (td.checklistResults && typeof td.checklistResults === 'object' && Object.keys(td.checklistResults).length > 0) {
        typesWithChecklistResults.push(types[i]);
      }
      if (td.checklistCustom && typeof td.checklistCustom === 'object' && Object.keys(td.checklistCustom).length > 0) {
        typesWithChecklistCustom.push(types[i]);
      }
      if (td.latestReport && typeof td.latestReport === 'object') {
        typesWithLatestReport.push(types[i]);
      }
      if (td.checkResults && typeof td.checkResults === 'object' && Object.keys(td.checkResults).length > 0) {
        typesWithCheckResults.push(types[i]);
      }
    }

    if (typesWithChecklistResults.length === 0 && typesWithChecklistCustom.length === 0
      && typesWithLatestReport.length === 0 && typesWithCheckResults.length === 0) {
      return;
    }

    var allSuccess = true;
    var migratedCount = 0;
    var skippedCount = 0;

    // 1. 迁移 checklistResults（按 trade 分组 → checklist_results 集合，三元组 type+trade）
    if (typesWithChecklistResults.length > 0) {
      await ensureCollection('checklist_results');
      var existingResultsRes = await db.collection('checklist_results').where({ openid: openid }).limit(100).get();
      var existingResultsKeys = {};
      for (var er = 0; er < existingResultsRes.data.length; er++) {
        var dR = existingResultsRes.data[er];
        existingResultsKeys[(dR.type || 'rough') + '|' + dR.trade] = true;
      }
      for (var t1 = 0; t1 < typesWithChecklistResults.length; t1++) {
        var type1 = typesWithChecklistResults[t1];
        var resultsByTrade = userDataDoc.typeData[type1].checklistResults;
        var trades1 = Object.keys(resultsByTrade);
        for (var tr1 = 0; tr1 < trades1.length; tr1++) {
          var trade1 = trades1[tr1];
          // value 可能是 JSON 字符串（本地存储格式）或对象（云端格式），安全 parse
          var rawVal = resultsByTrade[trade1];
          if (typeof rawVal === 'string') {
            try { rawVal = JSON.parse(rawVal); } catch (e) { rawVal = {}; }
          }
          if (!rawVal || typeof rawVal !== 'object') rawVal = {};
          // 已有云端副本（type+trade 匹配），跳过
          if (existingResultsKeys[type1 + '|' + trade1]) {
            skippedCount++;
            continue;
          }
          try {
            await db.collection('checklist_results').add({
              data: {
                openid: openid,
                type: type1,
                trade: trade1,
                results: rawVal.results || {},
                problemPhotos: rawVal.problemPhotos || {},
                problemRemarks: rawVal.problemRemarks || {},
                created_at: db.serverDate(),
                updated_at: db.serverDate()
              }
            });
            migratedCount++;
            existingResultsKeys[type1 + '|' + trade1] = true;
          } catch (e) {
            console.log('[migrate] checklistResults 迁移失败 type=' + type1 + ' trade=' + trade1 + ':', e.message);
            allSuccess = false;
          }
        }
      }
    }

    // 2. 迁移 checklistCustom（按 trade 分组 → checklist_custom 集合，三元组 type+trade）
    if (typesWithChecklistCustom.length > 0) {
      await ensureCollection('checklist_custom');
      var existingCustomRes = await db.collection('checklist_custom').where({ openid: openid }).limit(100).get();
      var existingCustomKeys = {};
      for (var ec = 0; ec < existingCustomRes.data.length; ec++) {
        var dC = existingCustomRes.data[ec];
        existingCustomKeys[(dC.type || 'rough') + '|' + dC.trade] = true;
      }
      for (var t2 = 0; t2 < typesWithChecklistCustom.length; t2++) {
        var type2 = typesWithChecklistCustom[t2];
        var customByTrade = userDataDoc.typeData[type2].checklistCustom;
        var trades2 = Object.keys(customByTrade);
        for (var tr2 = 0; tr2 < trades2.length; tr2++) {
          var trade2 = trades2[tr2];
          var rawCustom = customByTrade[trade2];
          if (typeof rawCustom === 'string') {
            try { rawCustom = JSON.parse(rawCustom); } catch (e) { rawCustom = []; }
          }
          if (!Array.isArray(rawCustom)) rawCustom = [];
          if (existingCustomKeys[type2 + '|' + trade2]) {
            skippedCount++;
            continue;
          }
          try {
            await db.collection('checklist_custom').add({
              data: {
                openid: openid,
                type: type2,
                trade: trade2,
                items: rawCustom,
                created_at: db.serverDate(),
                updated_at: db.serverDate()
              }
            });
            migratedCount++;
            existingCustomKeys[type2 + '|' + trade2] = true;
          } catch (e) {
            console.log('[migrate] checklistCustom 迁移失败 type=' + type2 + ' trade=' + trade2 + ':', e.message);
            allSuccess = false;
          }
        }
      }
    }

    // 3. 迁移 latestReport（标量 → latest_reports 集合，二元组 type）
    if (typesWithLatestReport.length > 0) {
      await ensureCollection('latest_reports');
      var existingReportRes = await db.collection('latest_reports').where({ openid: openid }).limit(100).get();
      var existingReportKeys = {};
      for (var erp = 0; erp < existingReportRes.data.length; erp++) {
        var dP = existingReportRes.data[erp];
        existingReportKeys[dP.type || 'rough'] = true;
      }
      for (var t3 = 0; t3 < typesWithLatestReport.length; t3++) {
        var type3 = typesWithLatestReport[t3];
        var reportData = userDataDoc.typeData[type3].latestReport;
        if (typeof reportData === 'string') {
          try { reportData = JSON.parse(reportData); } catch (e) { reportData = null; }
        }
        if (!reportData || typeof reportData !== 'object') continue;
        if (existingReportKeys[type3]) {
          skippedCount++;
          continue;
        }
        try {
          await db.collection('latest_reports').add({
            data: {
              openid: openid,
              type: type3,
              trade: reportData.trade || '',
              check_mode: reportData.check_mode || '',
              summary: reportData.summary || {},
              results: reportData.results || {},
              problemPhotos: reportData.problemPhotos || {},
              problemRemarks: reportData.problemRemarks || {},
              items: reportData.items || [],
              report_date: reportData.report_date || '',
              created_at: db.serverDate(),
              updated_at: db.serverDate()
            }
          });
          migratedCount++;
          existingReportKeys[type3] = true;
        } catch (e) {
          console.log('[migrate] latestReport 迁移失败 type=' + type3 + ':', e.message);
          allSuccess = false;
        }
      }
    }

    // 4. 迁移 checkResults（按 trade 分组的对象 → check_results 集合，二元组 type）
    //    checkResults 整体作为 results 字段存储（key 是 trade，value 是 {trade, uncheckedCount, ...}）
    if (typesWithCheckResults.length > 0) {
      await ensureCollection('check_results');
      var existingCheckRes = await db.collection('check_results').where({ openid: openid }).limit(100).get();
      var existingCheckKeys = {};
      for (var ek = 0; ek < existingCheckRes.data.length; ek++) {
        var dK = existingCheckRes.data[ek];
        existingCheckKeys[dK.type || 'rough'] = true;
      }
      for (var t4 = 0; t4 < typesWithCheckResults.length; t4++) {
        var type4 = typesWithCheckResults[t4];
        var checkResultsData = userDataDoc.typeData[type4].checkResults;
        if (typeof checkResultsData === 'string') {
          try { checkResultsData = JSON.parse(checkResultsData); } catch (e) { checkResultsData = {}; }
        }
        if (!checkResultsData || typeof checkResultsData !== 'object') continue;
        if (existingCheckKeys[type4]) {
          skippedCount++;
          continue;
        }
        try {
          await db.collection('check_results').add({
            data: {
              openid: openid,
              type: type4,
              results: checkResultsData,
              created_at: db.serverDate(),
              updated_at: db.serverDate()
            }
          });
          migratedCount++;
          existingCheckKeys[type4] = true;
        } catch (e) {
          console.log('[migrate] checkResults 迁移失败 type=' + type4 + ':', e.message);
          allSuccess = false;
        }
      }
    }

    // 全部成功后，从 user_data 删除这些历史字段（避免文档膨胀）
    // 注意：即使所有数据都有副本（未迁移），也要删除 user_data 里的历史字段（清理历史数据）
    if (allSuccess && (typesWithChecklistResults.length > 0 || typesWithChecklistCustom.length > 0
      || typesWithLatestReport.length > 0 || typesWithCheckResults.length > 0)) {
      try {
        var updateData = {};
        for (var r1 = 0; r1 < typesWithChecklistResults.length; r1++) {
          updateData['typeData.' + typesWithChecklistResults[r1] + '.checklistResults'] = _.remove();
        }
        for (var r2 = 0; r2 < typesWithChecklistCustom.length; r2++) {
          updateData['typeData.' + typesWithChecklistCustom[r2] + '.checklistCustom'] = _.remove();
        }
        for (var r3 = 0; r3 < typesWithLatestReport.length; r3++) {
          updateData['typeData.' + typesWithLatestReport[r3] + '.latestReport'] = _.remove();
        }
        for (var r4 = 0; r4 < typesWithCheckResults.length; r4++) {
          updateData['typeData.' + typesWithCheckResults[r4] + '.checkResults'] = _.remove();
        }
        await db.collection('user_data').doc(userDataDoc._id).update({ data: updateData });
        console.log('[migrate] 已清理 user_data checklist 字段, openid:', openid,
          '迁移条数:', migratedCount,
          '已有副本跳过:', skippedCount);
      } catch (e) {
        console.log('[migrate] 清理 user_data 失败:', e.message);
      }
    }
  } catch (e) {
    console.log('[migrateFromUserData] 异常:', e.message);
  }
}
