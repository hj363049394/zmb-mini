// migrateStageIds 云函数 — 云端集合 stage_id 全局唯一化迁移
// 处理集合：bookkeeping / tucao_posts / inspirations / budgets / todos
// 迁移策略：对每条记录 backfill stage_id（按 stage 名反查 + normalize 旧格式）+ sub_stage_id
// 幂等：已有正确 stage_id 的记录跳过；按 _migrated_stage_id_v3 标记避免重复处理
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 阶段定义副本（与 miniprogram/data/stages.js 保持一致）
// 云函数端无法直接 require 前端文件，此处内联精简版
const STAGES = {
  rough: [
    { id: 'rough_stage_1', name: '开工准备', legacyNames: ['前期准备'], subs: [
      { id: 'sub_yf', name: '精细验房' }, { id: 'sub_sj', name: '设计方案确认' }, { id: 'sub_wyb', name: '物业报备' }
    ]},
    { id: 'rough_stage_2', name: '水电瓦工', legacyNames: ['基础工程'], subs: [
      { id: 'sub_cj', name: '拆改' }, { id: 'sub_sd', name: '水电' }, { id: 'sub_fc', name: '封窗' },
      { id: 'sub_fs', name: '防水' }, { id: 'sub_blg', name: '包立管' }, { id: 'sub_wg', name: '瓦工' },
      { id: 'sub_cts', name: '窗台石门槛石' }, { id: 'sub_mf', name: '美缝' }
    ]},
    { id: 'rough_stage_3', name: '木工油漆', legacyNames: ['面子工程'], subs: [
      { id: 'sub_mg', name: '木工' }, { id: 'sub_yq', name: '油漆' }
    ]},
    { id: 'rough_stage_4', name: '主材安装', legacyNames: ['安装工程'], subs: [
      { id: 'sub_cwd', name: '厨卫吊顶' }, { id: 'sub_cg', name: '橱柜安装' }, { id: 'sub_dzg', name: '定制家具安装' },
      { id: 'sub_men', name: '木门安装' }, { id: 'sub_db', name: '地板安装' }, { id: 'sub_kg', name: '开关插座安装' },
      { id: 'sub_dj', name: '灯具安装' }, { id: 'sub_wy', name: '卫浴安装' }, { id: 'sub_cl', name: '窗帘安装' }
    ]},
    { id: 'rough_stage_5', name: '软装入住', legacyNames: ['收尾入住'], subs: [
      { id: 'sub_bj', name: '保洁' }, { id: 'sub_tf', name: '通风' }, { id: 'sub_rz', name: '软装' }
    ]}
  ],
  partial: [
    { id: 'partial_stage_1', name: '开工准备', legacyNames: [], subs: [
      { id: 'sub_p_kj', name: '空间选择' }, { id: 'sub_p_fa', name: '方案确认' },
      { id: 'sub_p_bh', name: '成品保护' }, { id: 'sub_wyb', name: '物业报备' }
    ]},
    { id: 'partial_stage_2', name: '局部施工', legacyNames: ['局部施工'], subs: [
      { id: 'sub_p_cc', name: '局部拆除' }, { id: 'sub_sd', name: '水电' }, { id: 'sub_fs', name: '防水' },
      { id: 'sub_blg', name: '包立管' }, { id: 'sub_wg', name: '瓦工' },
      { id: 'sub_cts', name: '窗台石门槛石' }, { id: 'sub_mf', name: '美缝' }
    ]},
    { id: 'partial_stage_3', name: '安装收尾', legacyNames: ['安装收尾'], subs: [
      { id: 'sub_cwd', name: '厨卫吊顶' }, { id: 'sub_cg', name: '橱柜安装' }, { id: 'sub_dzg', name: '定制家具安装' },
      { id: 'sub_wy', name: '卫浴安装' }, { id: 'sub_dj', name: '灯具安装' },
      { id: 'sub_cl', name: '窗帘安装' }, { id: 'sub_bj', name: '保洁' }
    ]}
  ],
  luxury: [
    { id: 'luxury_stage_1', name: '开工准备', legacyNames: ['前期准备'], subs: [
      { id: 'sub_l_pg', name: '原有设施评估' }, { id: 'sub_sj', name: '改造方案确认' }
    ]},
    { id: 'luxury_stage_2', name: '木工油漆', legacyNames: ['局部改造'], subs: [
      { id: 'sub_l_qm', name: '墙面翻新' }, { id: 'sub_dj', name: '灯具更换' }, { id: 'sub_wy', name: '卫浴更换' }
    ]},
    { id: 'luxury_stage_3', name: '软装入住', legacyNames: ['软装搭配'], subs: [
      { id: 'sub_l_jj', name: '家具选购' }, { id: 'sub_cl', name: '窗帘安装' },
      { id: 'sub_rz', name: '软装布置' }, { id: 'sub_bj', name: '保洁' }
    ]}
  ]
};

// 根据装修类型 + stage 名反查 stage_id（含历史名）
function resolveStageIdByName(stageName, type) {
  if (!stageName) return '';
  var stages = STAGES[type] || STAGES.rough;
  for (var i = 0; i < stages.length; i++) {
    if (stages[i].name === stageName) return stages[i].id;
    if (stages[i].legacyNames && stages[i].legacyNames.indexOf(stageName) >= 0) return stages[i].id;
  }
  return '';
}

// normalize 旧格式 stage_id（如 stage_1 → rough_stage_1）
function normalizeStageId(stageId, type) {
  if (!stageId) return '';
  if (stageId.indexOf('rough_') === 0 || stageId.indexOf('partial_') === 0 || stageId.indexOf('luxury_') === 0) {
    return stageId;
  }
  var prefix = (type === 'partial') ? 'partial' : (type === 'luxury') ? 'luxury' : 'rough';
  return prefix + '_' + stageId;
}

// 根据 stage_id + sub 名 反查 sub_stage_id
function resolveSubStageId(stageId, subName, type) {
  if (!stageId || !subName) return '';
  var stages = STAGES[type] || STAGES.rough;
  for (var i = 0; i < stages.length; i++) {
    if (stages[i].id === stageId) {
      for (var j = 0; j < stages[i].subs.length; j++) {
        if (stages[i].subs[j].name === subName) return stages[i].subs[j].id;
      }
    }
  }
  return '';
}

// 推断记录的装修类型（基于 stage 名匹配，无法确定时默认 rough）
function inferType(stageName, stageId) {
  if (stageId) {
    if (stageId.indexOf('partial_') === 0) return 'partial';
    if (stageId.indexOf('luxury_') === 0) return 'luxury';
    if (stageId.indexOf('rough_') === 0) return 'rough';
  }
  if (stageName) {
    if (stageName === '局部施工' || stageName === '安装收尾') return 'partial';
    if (stageName === '软装搭配' || stageName === '局部改造') return 'luxury';
  }
  return 'rough';
}

function getStageNameById(stageId, type) {
  var stages = STAGES[type] || STAGES.rough;
  for (var i = 0; i < stages.length; i++) {
    if (stages[i].id === stageId) return stages[i].name;
  }
  return '';
}

// 支持单集合迁移 + 时间预算（避免超时）：到点自动返回进度，可重复调用续跑
// 用法：
//   { dryRun: true }                       — 预览全部集合待迁移数量
//   { dryRun: false }                      — 按集合顺序迁移，到时间预算自动返回
//   { dryRun: false, collection: 'tucao_posts' } — 只迁移指定集合
//   { dryRun: false, collection: 'tucao_posts', maxBatch: 5 } — 限制批次数（调试用）
exports.main = async (event, context) => {
  var dryRun = event.dryRun === true;
  var targetCollection = event.collection || '';  // 指定单集合，空则按顺序处理全部
  var maxBatch = event.maxBatch || 0;             // 限制批次数（0=不限），调试或控制单次执行时长
  var timeBudgetMs = event.timeBudgetMs || 50000; // 默认 50 秒时间预算，留 10 秒给返回
  var startTime = Date.now();

  // 集合处理顺序：tucao_posts 优先（最影响线上查询性能）
  var allCollections = ['tucao_posts', 'bookkeeping', 'inspirations', 'budgets', 'todos'];
  var migrateFns = {
    bookkeeping: migrateBookkeepingRecord,
    tucao_posts: migrateTucaoRecord,
    inspirations: migrateInspirationRecord,
    budgets: migrateBudgetRecord,
    todos: migrateTodoRecord
  };

  var results = { code: 0, dryRun: dryRun, migrated: {}, remaining: {} };

  // 待处理集合列表
  var collections = targetCollection ? [targetCollection] : allCollections;

  try {
    for (var ci = 0; ci < collections.length; ci++) {
      var name = collections[ci];
      // 时间预算检查：剩余不足 5 秒则提前返回，留待下次续跑
      if (Date.now() - startTime > timeBudgetMs) {
        results.timeUp = true;
        results.msg = '时间预算耗尽，请再次调用以继续迁移剩余集合';
        break;
      }

      var fn = migrateFns[name];
      if (!fn) {
        results.migrated[name] = { error: 'unknown collection' };
        continue;
      }

      var r = await migrateCollection(name, dryRun, fn, maxBatch, startTime, timeBudgetMs);
      results.migrated[name] = r;
      // 记录剩余未迁移数量（用于判断是否需要再次调用）
      try {
        var remainCount = await db.collection(name).where({ _migrated_stage_id_v3: _.neq(true) }).count();
        results.remaining[name] = remainCount.total;
      } catch (e) {
        results.remaining[name] = -1;
      }
    }
  } catch (e) {
    results.code = -1;
    results.msg = e.message;
  }

  results.elapsedMs = Date.now() - startTime;
  // 是否所有集合都已迁移完成
  var allDone = true;
  Object.keys(results.remaining).forEach(function (k) {
    if (results.remaining[k] > 0) allDone = false;
  });
  results.allDone = allDone && !results.timeUp;
  return results;
};

// 通用集合迁移：分批拉取未迁移记录，逐条处理
// 新增 maxBatch（限制批次数，0=不限）、startTime / timeBudgetMs（时间预算，超时自动停止）
async function migrateCollection(name, dryRun, migrateFn, maxBatch, startTime, timeBudgetMs) {
  var totalCount = 0;
  var migratedCount = 0;
  var batchSize = 100;
  var batchIdx = 0;

  try {
    var countRes = await db.collection(name).where({ _migrated_stage_id_v3: _.neq(true) }).count();
    totalCount = countRes.total;
  } catch (e) {
    return { total: 0, migrated: 0, error: 'collection not found' };
  }

  while (totalCount > 0) {
    // 批次限制（调试或控制单次执行时长）
    if (maxBatch > 0 && batchIdx >= maxBatch) {
      return { total: totalCount, migrated: migratedCount, stopped: 'maxBatch reached' };
    }
    // 时间预算检查
    if (startTime && timeBudgetMs && Date.now() - startTime > timeBudgetMs) {
      return { total: totalCount, migrated: migratedCount, stopped: 'time budget' };
    }

    var res;
    try {
      res = await db.collection(name).where({ _migrated_stage_id_v3: _.neq(true) })
        .limit(batchSize).get();
    } catch (e) {
      break;
    }
    if (!res.data || res.data.length === 0) break;

    for (var i = 0; i < res.data.length; i++) {
      var doc = res.data[i];
      var updates = migrateFn(doc);
      if (updates && Object.keys(updates).length > 0) {
        if (!dryRun) {
          try {
            await db.collection(name).doc(doc._id).update({ data: updates });
          } catch (e) {}
        }
        migratedCount++;
      } else {
        if (!dryRun) {
          try {
            await db.collection(name).doc(doc._id).update({ data: { _migrated_stage_id_v3: true } });
          } catch (e) {}
        }
      }
    }
    batchIdx++;
    // 重新计数（已标记的会减少）
    try {
      var newCount = await db.collection(name).where({ _migrated_stage_id_v3: _.neq(true) }).count();
      totalCount = newCount.total;
    } catch (e) {
      break;
    }
  }

  return { total: totalCount, migrated: migratedCount };
}

// 记账记录迁移
function migrateBookkeepingRecord(doc) {
  var updates = {};
  var type = inferType(doc.stage, doc.stage_id);

  if (doc.stage_id) {
    var normalized = normalizeStageId(doc.stage_id, type);
    if (normalized && normalized !== doc.stage_id) updates.stage_id = normalized;
  } else if (doc.stage && doc.stage !== '其他') {
    var resolved = resolveStageIdByName(doc.stage, type);
    if (resolved) {
      updates.stage_id = resolved;
      var currentName = getStageNameById(resolved, type);
      if (currentName && currentName !== doc.stage) updates.stage = currentName;
    }
  }

  if (!doc.sub_stage_id && doc.category && (updates.stage_id || doc.stage_id)) {
    var sid = updates.stage_id || normalizeStageId(doc.stage_id, type);
    var subId = resolveSubStageId(sid, doc.category, type);
    if (subId) updates.sub_stage_id = subId;
  }

  updates._migrated_stage_id_v3 = true;
  return updates;
}

// 吐槽记录迁移
function migrateTucaoRecord(doc) {
  var updates = {};
  var type = inferType(doc.stage, doc.stage_id);

  if (doc.stage_id) {
    var normalized = normalizeStageId(doc.stage_id, type);
    if (normalized && normalized !== doc.stage_id) updates.stage_id = normalized;
  } else if (doc.stage) {
    var resolved = resolveStageIdByName(doc.stage, type);
    if (resolved) {
      updates.stage_id = resolved;
      var currentName = getStageNameById(resolved, type);
      if (currentName && currentName !== doc.stage) updates.stage = currentName;
    }
  }

  if (!doc.sub_stage_id && doc.subStage && (updates.stage_id || doc.stage_id)) {
    var sid = updates.stage_id || normalizeStageId(doc.stage_id, type);
    var subId = resolveSubStageId(sid, doc.subStage, type);
    if (subId) updates.sub_stage_id = subId;
  }

  updates._migrated_stage_id_v3 = true;
  return updates;
}

// 灵感图迁移
function migrateInspirationRecord(doc) {
  var updates = {};
  var type = inferType(doc.stage, doc.stage_id);

  if (!doc.stage_id) {
    var stages = STAGES[type] || STAGES.rough;
    for (var i = 0; i < stages.length; i++) {
      for (var j = 0; j < stages[i].subs.length; j++) {
        if (stages[i].subs[j].id === doc.stage || stages[i].subs[j].name === doc.stageName) {
          updates.stage_id = stages[i].id;
          updates.sub_stage_id = stages[i].subs[j].id;
          break;
        }
      }
      if (updates.stage_id) break;
    }
  } else {
    var normalized = normalizeStageId(doc.stage_id, type);
    if (normalized && normalized !== doc.stage_id) updates.stage_id = normalized;
  }

  updates._migrated_stage_id_v3 = true;
  return updates;
}

// 预算记录迁移
function migrateBudgetRecord(doc) {
  var updates = {};
  if (doc.stage_budgets && !doc.stage_display) {
    updates.stage_display = {};
  }
  updates._migrated_stage_id_v3 = true;
  return updates;
}

// todos 迁移
function migrateTodoRecord(doc) {
  var updates = {};
  var type = inferType(doc.stage_name, doc.stage_id);

  if (doc.stage_id) {
    var normalized = normalizeStageId(doc.stage_id, type);
    if (normalized && normalized !== doc.stage_id) updates.stage_id = normalized;
  }

  updates._migrated_stage_id_v3 = true;
  return updates;
}
