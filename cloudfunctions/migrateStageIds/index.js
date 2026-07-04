// migrateStageIds 云函数 — 云端集合 stage_id 全局唯一化迁移
// 处理集合：bookkeeping / tucao_posts / inspirations / budgets / todos
// 迁移策略：对每条记录 backfill stage_id（按 stage 名反查 + normalize 旧格式）+ sub_stage_id
// v4: second 类型阶段重组（拆改拆出独立"拆旧工程"阶段，3-5阶段整体后移1位）
// 幂等：已有正确 stage_id 的记录跳过；按 _migrated_stage_id_v4 标记避免重复处理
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
  // v4: 二手房独立6阶段配置（含拆旧工程阶段）
  second: [
    { id: 'second_stage_1', name: '开工准备', legacyNames: ['前期准备'], subs: [
      { id: 'sub_yf', name: '精细验房' }, { id: 'sub_sj', name: '设计方案确认' }, { id: 'sub_wyb', name: '物业报备' }
    ]},
    { id: 'second_stage_2', name: '拆旧工程', legacyNames: [], subs: [
      { id: 'sub_s_cj', name: '拆改' }, { id: 'sub_s_cc', name: '拆除清运' },
      { id: 'sub_s_yb', name: '隐蔽检查' }, { id: 'sub_s_ys', name: '拆旧验收' }
    ]},
    { id: 'second_stage_3', name: '水电瓦工', legacyNames: ['基础工程'], subs: [
      { id: 'sub_sd', name: '水电' }, { id: 'sub_fc', name: '封窗' },
      { id: 'sub_fs', name: '防水' }, { id: 'sub_blg', name: '包立管' }, { id: 'sub_wg', name: '瓦工' },
      { id: 'sub_cts', name: '窗台石门槛石' }, { id: 'sub_mf', name: '美缝' }
    ]},
    { id: 'second_stage_4', name: '木工油漆', legacyNames: ['面子工程'], subs: [
      { id: 'sub_mg', name: '木工' }, { id: 'sub_yq', name: '油漆' }
    ]},
    { id: 'second_stage_5', name: '主材安装', legacyNames: ['安装工程'], subs: [
      { id: 'sub_cwd', name: '厨卫吊顶' }, { id: 'sub_cg', name: '橱柜安装' }, { id: 'sub_dzg', name: '定制家具安装' },
      { id: 'sub_men', name: '木门安装' }, { id: 'sub_db', name: '地板安装' }, { id: 'sub_kg', name: '开关插座安装' },
      { id: 'sub_dj', name: '灯具安装' }, { id: 'sub_wy', name: '卫浴安装' }, { id: 'sub_cl', name: '窗帘安装' }
    ]},
    { id: 'second_stage_6', name: '软装入住', legacyNames: ['收尾入住'], subs: [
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

// v4: 二手房阶段重组映射表（v3 二手房复用 rough_ 前缀 → v4 独立 second_ 前缀）
const SECOND_STAGE_REMAP = {
  'rough_stage_1': 'second_stage_1',
  'rough_stage_2': 'second_stage_3',  // 默认水电瓦工；sub_cj 特殊处理到 second_stage_2
  'rough_stage_3': 'second_stage_4',
  'rough_stage_4': 'second_stage_5',
  'rough_stage_5': 'second_stage_6'
};
const SECOND_SUB_REMAP = {
  'sub_cj': { stage_id: 'second_stage_2', sub_stage_id: 'sub_s_cj' }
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
// v4: second 类型用 second_ 前缀
function normalizeStageId(stageId, type) {
  if (!stageId) return '';
  if (stageId.indexOf('rough_') === 0 || stageId.indexOf('partial_') === 0 ||
      stageId.indexOf('luxury_') === 0 || stageId.indexOf('second_') === 0) {
    return stageId;
  }
  var prefix = (type === 'partial') ? 'partial'
             : (type === 'luxury') ? 'luxury'
             : (type === 'second') ? 'second'
             : 'rough';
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

// 推断记录的装修类型（基于 stage_id 前缀或 stage 名匹配）
// v4: second 类型通过 second_ 前缀识别；旧 second 数据 stage_id 是 rough_ 前缀但无法区分，默认 rough
// 注：second 类型重组在 migrate 函数中按 decoration_type 字段判断（如有）
function inferType(stageName, stageId) {
  if (stageId) {
    if (stageId.indexOf('partial_') === 0) return 'partial';
    if (stageId.indexOf('luxury_') === 0) return 'luxury';
    if (stageId.indexOf('second_') === 0) return 'second';
    if (stageId.indexOf('rough_') === 0) return 'rough';
  }
  if (stageName) {
    if (stageName === '局部施工' || stageName === '安装收尾') return 'partial';
    if (stageName === '软装搭配' || stageName === '局部改造') return 'luxury';
    if (stageName === '拆旧工程') return 'second';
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

exports.main = async (event, context) => {
  var results = { code: 0, migrated: {} };
  var dryRun = event.dryRun === true;

  try {
    results.migrated.bookkeeping = await migrateCollection('bookkeeping', dryRun, migrateBookkeepingRecord);
    results.migrated.tucao_posts = await migrateCollection('tucao_posts', dryRun, migrateTucaoRecord);
    results.migrated.inspirations = await migrateCollection('inspirations', dryRun, migrateInspirationRecord);
    results.migrated.budgets = await migrateCollection('budgets', dryRun, migrateBudgetRecord);
    results.migrated.todos = await migrateCollection('todos', dryRun, migrateTodoRecord);
    results.dryRun = dryRun;
  } catch (e) {
    results.code = -1;
    results.msg = e.message;
  }
  return results;
};

// 通用集合迁移：分批拉取未迁移记录，逐条处理
async function migrateCollection(name, dryRun, migrateFn) {
  var totalCount = 0;
  var migratedCount = 0;
  var batchSize = 100;

  try {
    var countRes = await db.collection(name).where({ _migrated_stage_id_v4: _.neq(true) }).count();
    totalCount = countRes.total;
  } catch (e) {
    return { total: 0, migrated: 0, error: 'collection not found' };
  }

  while (totalCount > 0) {
    var res;
    try {
      res = await db.collection(name).where({ _migrated_stage_id_v4: _.neq(true) })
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
            await db.collection(name).doc(doc._id).update({ data: { _migrated_stage_id_v4: true } });
          } catch (e) {}
        }
      }
    }
    // 重新计数（已标记的会减少）
    try {
      var newCount = await db.collection(name).where({ _migrated_stage_id_v4: _.neq(true) }).count();
      totalCount = newCount.total;
    } catch (e) {
      break;
    }
  }

  return { total: totalCount, migrated: migratedCount };
}

// v4: 应用 second 类型阶段重组（rough_ 前缀 → second_ 前缀，sub_cj 拆出独立阶段）
// 仅对 decoration_type === 'second' 的记录生效
function applySecondRemap(doc, updates, subStageIdField) {
  var docType = doc.decoration_type || '';
  if (docType !== 'second') return false;
  var sid = updates.stage_id || doc.stage_id || '';
  if (!sid || sid.indexOf('rough_') !== 0) return false;

  var subId = updates.sub_stage_id || doc[subStageIdField] || '';
  // 先处理 sub_cj 重组（拆改拆出独立"拆旧工程"阶段）
  if (subId && SECOND_SUB_REMAP[subId]) {
    var remap = SECOND_SUB_REMAP[subId];
    updates.stage_id = remap.stage_id;
    updates.sub_stage_id = remap.sub_stage_id;
    return true;
  }
  // 兼容 category 名为"拆改"但无 sub_stage_id 的情况
  if (doc.category === '拆改' && (!subId || subId === 'sub_cj')) {
    updates.stage_id = 'second_stage_2';
    updates.sub_stage_id = 'sub_s_cj';
    return true;
  }
  // 其他 stage 整体后移
  if (SECOND_STAGE_REMAP[sid]) {
    updates.stage_id = SECOND_STAGE_REMAP[sid];
    return true;
  }
  return false;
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
    var sid0 = updates.stage_id || normalizeStageId(doc.stage_id, type);
    var subId0 = resolveSubStageId(sid0, doc.category, type);
    if (subId0) updates.sub_stage_id = subId0;
  }

  // v4: second 类型阶段重组
  applySecondRemap(doc, updates, 'sub_stage_id');

  updates._migrated_stage_id_v4 = true;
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
    var sid1 = updates.stage_id || normalizeStageId(doc.stage_id, type);
    var subId1 = resolveSubStageId(sid1, doc.subStage, type);
    if (subId1) updates.sub_stage_id = subId1;
  }

  // v4: second 类型阶段重组
  applySecondRemap(doc, updates, 'sub_stage_id');

  updates._migrated_stage_id_v4 = true;
  return updates;
}

// 灵感图迁移
function migrateInspirationRecord(doc) {
  var updates = {};
  var type = inferType(doc.stage, doc.stage_id);

  // v4: second 类型 — 旧 sub_cj 灵感图重组为 sub_s_cj
  if (doc.decoration_type === 'second' && !doc.stage_id) {
    if (doc.stage === 'sub_cj' || doc.stageName === '拆改') {
      updates.stage_id = 'second_stage_2';
      updates.sub_stage_id = 'sub_s_cj';
      updates.stage = 'sub_s_cj';
      updates.stageName = '拆改';
      updates._migrated_stage_id_v4 = true;
      return updates;
    }
  }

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

  updates._migrated_stage_id_v4 = true;
  return updates;
}

// 预算记录迁移
function migrateBudgetRecord(doc) {
  var updates = {};
  if (doc.stage_budgets && !doc.stage_display) {
    updates.stage_display = {};
  }
  // v4: second 类型预算的阶段重组（rough_stage_2 + sub_cj → second_stage_2 + sub_s_cj）
  // 简化处理：补充 stage_display 后，前端的 migrateBudgetData 会处理 keying 重组
  updates._migrated_stage_id_v4 = true;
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

  // v4: second 类型阶段重组
  applySecondRemap(doc, updates, 'sub_stage_id');

  updates._migrated_stage_id_v4 = true;
  return updates;
}
