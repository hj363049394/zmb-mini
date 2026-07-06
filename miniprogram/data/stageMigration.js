// stageMigration.js — stage_id 全局唯一化本地数据迁移
// 触发条件：本地存储的 stages_migration_version < stagesData.STAGES_VERSION
// 迁移范围：记账记录 / 预算数据 / 灵感图（按装修类型隔离存储）
// 迁移策略：backfill stage_id（按 stage 名通过 resolveStageIdByName 反查，含历史名映射）+
//           normalize 旧格式 stage_id（如 stage_1 → rough_stage_1）+
//           backfill sub_stage_id（按 category/sub 名匹配）+
//           v4: second 类型阶段重组（拆改拆出独立"拆旧工程"阶段，3-5阶段整体后移1位）
// todos 的 stage_id 由 todoStore.loadTodos 时的 normalizeTodoStageIds 处理，不在此处迁移
var stagesData = require('./stages.js');

// 执行本地数据迁移，返回是否有数据变更
function runLocalMigration() {
  // budgetData key 迁移：不受 STAGES_VERSION 限制，每次启动都尝试一次
  // 历史用户本地存在旧 'budgetData'（无 type 前缀），但新代码读写 '{type}_budgetData'
  // 不迁移会导致历史预算数据"丢失"（实际仍存于旧 key 但代码读不到）
  var keyMigrated = false;
  try {
    keyMigrated = migrateBudgetDataKey();
  } catch (e) {
    console.error('[stageMigration] budgetData key 迁移异常', e);
  }

  // checklist_results_ / latest_report key 修正迁移：不受 STAGES_VERSION 限制
  // 旧版本 app.js 写错了 key（少一个下划线），导致验收结果/最新报告无法跨设备同步
  // 此函数将错误的脏 key 数据迁回正确 key，并清理脏 key
  var checklistKeyMigrated = false;
  try {
    checklistKeyMigrated = migrateChecklistWrongKeys();
  } catch (e) {
    console.error('[stageMigration] checklist key 修正迁移异常', e);
  }

  var currentVersion = stagesData.STAGES_VERSION;
  var storedVersion = wx.getStorageSync('stages_migration_version') || '';
  if (storedVersion === currentVersion) return (keyMigrated || checklistKeyMigrated);

  var types = ['rough', 'second', 'partial', 'luxury'];
  var changed = keyMigrated || checklistKeyMigrated;

  // 记账记录 / 灵感图 按装修类型隔离存储（type 前缀）
  for (var i = 0; i < types.length; i++) {
    var type = types[i];
    changed = migrateBookkeepingRecords(type) || changed;
    changed = migrateInspirations(type) || changed;
  }
  // 预算数据按当前 decoration_type 的 stages 迁移 stage_id 结构
  changed = migrateBudgetData() || changed;

  wx.setStorageSync('stages_migration_version', currentVersion);
  if (changed) {
    console.log('[stageMigration] 本地数据已迁移到 STAGES_VERSION=' + currentVersion);
  }
  return changed;
}

// 历史脏 key 迁移：修正 app.js 旧版本写错的 checklist_results_/latest_report key
// 旧版本（V1.12 前）app.js 写入 'roughchecklist_results_水电'（少下划线）
// 新版本写入 'rough_checklist_results_水电'（正确）
// 此函数将脏 key 数据合并到正确 key，再清理脏 key
function migrateChecklistWrongKeys() {
  var types = ['rough', 'second', 'partial', 'luxury'];
  var trades = ['水电', '防水', '瓦工', '木工', '油漆', '安装', '拆改', '保洁', '通风', '软装',
                '局部拆除', '成品保护', '原有设施评估', '墙面翻新', '灯具更换', '卫浴更换', '家具选购'];
  var changed = false;

  for (var i = 0; i < types.length; i++) {
    var type = types[i];

    // 1. checklist_results_{trade}
    for (var j = 0; j < trades.length; j++) {
      var wrongKey = type + 'checklist_results_' + trades[j];
      var rightKey = type + '_checklist_results_' + trades[j];
      var wrongData = wx.getStorageSync(wrongKey);
      if (wrongData) {
        var rightData = wx.getStorageSync(rightKey);
        // 正确 key 已有数据时不覆盖，仅清脏 key
        if (!rightData) {
          wx.setStorageSync(rightKey, wrongData);
          console.log('[stageMigration] checklist_results 迁移:', wrongKey, '→', rightKey);
        }
        wx.removeStorageSync(wrongKey);
        changed = true;
      }
    }

    // 2. latest_report
    var wrongReportKey = type + 'latest_report';
    var rightReportKey = type + '_latest_report';
    var wrongReport = wx.getStorageSync(wrongReportKey);
    if (wrongReport) {
      var rightReport = wx.getStorageSync(rightReportKey);
      if (!rightReport) {
        wx.setStorageSync(rightReportKey, wrongReport);
        console.log('[stageMigration] latest_report 迁移:', wrongReportKey, '→', rightReportKey);
      }
      wx.removeStorageSync(wrongReportKey);
      changed = true;
    }
  }

  return changed;
}

// 历史数据迁移：将旧 'budgetData'（无 type 前缀）迁移到新 '{type}_budgetData'
// V1.12 之前：预算数据全局存储在 'budgetData'（无 type 前缀）
// V1.12 起：预算数据按装修类型隔离存储在 '{type}_budgetData'
// 此函数确保历史用户升级后预算数据不丢
function migrateBudgetDataKey() {
  var oldKey = 'budgetData';
  var oldBudget = wx.getStorageSync(oldKey);
  if (!oldBudget) return false;

  var type = wx.getStorageSync('decoration_type') || 'rough';
  var newKey = type + '_budgetData';
  var newBudget = wx.getStorageSync(newKey);

  // NEW key 已有数据：OLD key 是孤儿，直接清理（不覆盖 NEW）
  if (newBudget) {
    wx.removeStorageSync(oldKey);
    console.log('[stageMigration] OLD budgetData 已存在 NEW ' + newKey + '，清理孤儿 key');
    return false;
  }

  // OLD → NEW 迁移
  wx.setStorageSync(newKey, oldBudget);
  wx.removeStorageSync(oldKey);
  console.log('[stageMigration] budgetData 历史数据已迁移:', oldKey, '→', newKey);
  return true;
}

// v4: 二手房阶段重组映射表
// 旧 stage_id（v3 二手房复用 rough_ 前缀）→ 新 stage_id（v4 独立 second_ 前缀）
// rough_stage_1 → second_stage_1（开工准备，不变）
// rough_stage_2 + sub_cj（拆改） → second_stage_2 + sub_s_cj（拆出独立"拆旧工程"阶段）
// rough_stage_2 + 其他子阶段    → second_stage_3（水电瓦工，移除拆改）
// rough_stage_3 → second_stage_4（木工油漆，后移1位）
// rough_stage_4 → second_stage_5（主材安装，后移1位）
// rough_stage_5 → second_stage_6（软装入住，后移1位）
var SECOND_STAGE_REMAP = {
  'rough_stage_1': 'second_stage_1',
  'rough_stage_2': 'second_stage_3',  // 默认映射到水电瓦工；sub_cj 特殊处理到 second_stage_2
  'rough_stage_3': 'second_stage_4',
  'rough_stage_4': 'second_stage_5',
  'rough_stage_5': 'second_stage_6'
};
// sub_stage_id 重组映射（仅二手房需要）
// sub_cj（拆改）→ sub_s_cj（拆改，归属 second_stage_2 拆旧工程）
var SECOND_SUB_REMAP = {
  'sub_cj': { stage_id: 'second_stage_2', sub_stage_id: 'sub_s_cj' }
};

// 迁移记账记录：backfill stage_id + sub_stage_id，normalize 旧格式 stage_id
// v4: second 类型额外做阶段重组（rough_ 前缀 → second_ 前缀，拆改拆出独立阶段）
function migrateBookkeepingRecords(type) {
  var records = wx.getStorageSync(type + '_bookkeepingRecords');
  if (!records || !records.length) return false;
  var stages = stagesData.getStages(type);
  var changed = false;

  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    // backfill stage_id（按 stage 名反查，含历史名映射）
    if (!r.stage_id && r.stage && r.stage !== '其他') {
      var resolvedId = stagesData.resolveStageIdByName(r.stage, type);
      if (resolvedId) { r.stage_id = resolvedId; changed = true; }
    } else if (r.stage_id) {
      // 旧格式 stage_id（如 stage_1）补全为带 type 前缀的全局 id
      var normalized = stagesData.normalizeStageId(r.stage_id, type);
      if (normalized && normalized !== r.stage_id) { r.stage_id = normalized; changed = true; }
    }

    // v4: second 类型阶段重组（rough_ 前缀 → second_ 前缀，拆改拆出独立阶段）
    if (type === 'second' && r.stage_id && r.stage_id.indexOf('rough_') === 0) {
      // 先处理 sub_stage_id 重组（sub_cj → sub_s_cj 并改 stage_id）
      if (r.sub_stage_id && SECOND_SUB_REMAP[r.sub_stage_id]) {
        var remap = SECOND_SUB_REMAP[r.sub_stage_id];
        r.sub_stage_id = remap.sub_stage_id;
        r.stage_id = remap.stage_id;
        changed = true;
      } else if (SECOND_STAGE_REMAP[r.stage_id]) {
        r.stage_id = SECOND_STAGE_REMAP[r.stage_id];
        changed = true;
      }
      // 也兼容 category 名为"拆改"但无 sub_stage_id 的情况
      if (r.category === '拆改' && (!r.sub_stage_id || r.sub_stage_id === 'sub_cj')) {
        r.stage_id = 'second_stage_2';
        r.sub_stage_id = 'sub_s_cj';
        changed = true;
      }
    }

    // backfill sub_stage_id by category name within the stage
    if (!r.sub_stage_id && r.category && r.stage_id) {
      for (var j = 0; j < stages.length; j++) {
        if (stages[j].id === r.stage_id) {
          for (var k = 0; k < stages[j].sub_stages.length; k++) {
            if (stages[j].sub_stages[k].name === r.category) {
              r.sub_stage_id = stages[j].sub_stages[k].id;
              changed = true;
              break;
            }
          }
          break;
        }
      }
    }
  }

  if (changed) wx.setStorageSync(type + '_bookkeepingRecords', records);
  return changed;
}

// 迁移预算数据：确保 stageBudgets 按 stage_id keyed，补充 stageDisplay
// 预算数据按装修类型隔离存储在 '{type}_budgetData'，按当前 decoration_type 的 stages 进行迁移
// v4: second 类型支持阶段重组（旧 rough_stage_2 的 sub_cj 预算迁移到 second_stage_2）
function migrateBudgetData() {
  var type = wx.getStorageSync('decoration_type') || 'rough';
  var budget = wx.getStorageSync(type + '_budgetData');
  if (!budget || !budget.stageBudgets) return false;
  var stages = stagesData.getStages(type);
  var legacyMap = stagesData.LEGACY_STAGE_NAME_TO_ID || {};
  var oldBudgets = budget.stageBudgets;
  var newBudgets = {};
  var newDisplay = budget.stageDisplay || {};
  var changed = false;

  // v4: second 类型 — 先把旧 rough_stage_2 中的 sub_cj 预算迁移到 second_stage_2
  if (type === 'second') {
    var legacyStage2 = oldBudgets['rough_stage_2'] || oldBudgets['水电瓦工'];
    if (legacyStage2 && (legacyStage2['sub_cj'] !== undefined || legacyStage2['拆改'] !== undefined)) {
      var cjBudget = legacyStage2['sub_cj'] !== undefined ? legacyStage2['sub_cj'] : legacyStage2['拆改'];
      if (!newBudgets['second_stage_2']) newBudgets['second_stage_2'] = {};
      newBudgets['second_stage_2']['sub_s_cj'] = cjBudget;
      changed = true;
      // 从 legacyStage2 中删除已迁移的拆改预算
      if (legacyStage2['sub_cj'] !== undefined) delete legacyStage2['sub_cj'];
      if (legacyStage2['拆改'] !== undefined) delete legacyStage2['拆改'];
      // 把剩余的 sub 预算（水电/封窗/防水等）迁移到 second_stage_3
      var hasRemaining = false;
      for (var subK in legacyStage2) {
        if (!newBudgets['second_stage_3']) newBudgets['second_stage_3'] = {};
        newBudgets['second_stage_3'][subK] = legacyStage2[subK];
        hasRemaining = true;
      }
      if (hasRemaining) changed = true;
    }
  }

  for (var i = 0; i < stages.length; i++) {
    var stage = stages[i];
    // v4: second 类型跳过已通过重组处理的 stage_2 / stage_3（避免被覆盖）
    if (type === 'second' && (stage.id === 'second_stage_2' || stage.id === 'second_stage_3')) {
      // 仍需补充 stageDisplay
      if (!newDisplay[stage.id]) {
        var subDisp2 = {};
        for (var m = 0; m < stage.sub_stages.length; m++) {
          subDisp2[stage.sub_stages[m].id] = stage.sub_stages[m].name;
        }
        newDisplay[stage.id] = { name: stage.name, icon: stage.icon, subs: subDisp2 };
        changed = true;
      }
      // 如果 newBudgets 已有该 stage 的预算（来自重组），跳过常规流程
      if (newBudgets[stage.id]) continue;
    }
    // 优先按 stage_id 取；fallback 按 stage.name 取；最后按历史名取（反查 LEGACY_STAGE_NAME_TO_ID）
    var subBudgets = oldBudgets[stage.id];
    if (!subBudgets) subBudgets = oldBudgets[stage.name];
    if (!subBudgets) {
      // v4: second 类型 — 旧 rough_stage_N 映射到 second_stage_(N+1)
      if (type === 'second') {
        // 反查 SECOND_STAGE_REMAP 找原 rough_stage_id
        var roughSrcId = '';
        Object.keys(SECOND_STAGE_REMAP).forEach(function (rid) {
          if (SECOND_STAGE_REMAP[rid] === stage.id) roughSrcId = rid;
        });
        if (roughSrcId && oldBudgets[roughSrcId]) subBudgets = oldBudgets[roughSrcId];
      }
      if (!subBudgets) {
        // 反查历史名映射表
        Object.keys(legacyMap).forEach(function (legacyName) {
          if (legacyMap[legacyName] === stage.id && oldBudgets[legacyName] && !subBudgets) {
            subBudgets = oldBudgets[legacyName];
          }
        });
      }
    }
    if (!subBudgets) continue;

    // 旧格式用 stage.name 或历史名作 key → 改为 stage.id
    if (!oldBudgets[stage.id]) changed = true;

    var newSubBudgets = {};
    for (var subKey in subBudgets) {
      // subKey 可能是 sub_stage_id 或 sub_stage name → 统一为 sub_stage_id
      var subId = subKey;
      for (var j = 0; j < stage.sub_stages.length; j++) {
        if (stage.sub_stages[j].name === subKey || stage.sub_stages[j].id === subKey) {
          subId = stage.sub_stages[j].id;
          if (subId !== subKey) changed = true;
          break;
        }
      }
      newSubBudgets[subId] = subBudgets[subKey];
    }
    newBudgets[stage.id] = newSubBudgets;

    // 补充 stageDisplay（云函数端展示名映射）
    if (!newDisplay[stage.id]) {
      var subDisplay = {};
      for (var k = 0; k < stage.sub_stages.length; k++) {
        subDisplay[stage.sub_stages[k].id] = stage.sub_stages[k].name;
      }
      newDisplay[stage.id] = { name: stage.name, icon: stage.icon, subs: subDisplay };
      changed = true;
    }
  }

  if (changed) {
    budget.stageBudgets = newBudgets;
    budget.stageDisplay = newDisplay;
    wx.setStorageSync(type + '_budgetData', budget);
  }
  return changed;
}

// 迁移灵感图：backfill stage_id（parent）+ sub_stage_id
// 灵感图的 stage 字段存的是 sub_stage_id（如 sub_yf），stageName 存的是子阶段名
// v4: second 类型 — 旧 sub_cj 重组为 sub_s_cj（归属 second_stage_2 拆旧工程）
function migrateInspirations(type) {
  var saved = wx.getStorageSync(type + '_inspirations');
  if (!saved) return false;
  var list;
  try {
    list = typeof saved === 'string' ? JSON.parse(saved) : saved;
  } catch (e) { return false; }
  if (!list || !list.length) return false;

  var stages = stagesData.getStages(type);
  var changed = false;

  for (var i = 0; i < list.length; i++) {
    var item = list[i];

    // v4: second 类型 — 旧 sub_cj 灵感图重组为 sub_s_cj（stage_id = second_stage_2）
    if (type === 'second' && !item.stage_id) {
      var oldStage = item.stage || '';
      var oldStageName = item.stageName || '';
      if (oldStage === 'sub_cj' || oldStageName === '拆改') {
        item.stage_id = 'second_stage_2';
        item.sub_stage_id = 'sub_s_cj';
        item.stage = 'sub_s_cj';
        item.stageName = '拆改';
        changed = true;
        continue;
      }
    }

    if (item.stage_id) continue; // 已有 stage_id，跳过
    // item.stage 存的是 sub_stage_id，反查 parent stage_id
    var found = false;
    for (var j = 0; j < stages.length; j++) {
      for (var k = 0; k < stages[j].sub_stages.length; k++) {
        if (stages[j].sub_stages[k].id === item.stage ||
            stages[j].sub_stages[k].name === item.stageName) {
          item.stage_id = stages[j].id;
          item.sub_stage_id = stages[j].sub_stages[k].id;
          changed = true;
          found = true;
          break;
        }
      }
      if (found) break;
    }
  }

  if (changed) {
    wx.setStorageSync(type + '_inspirations', JSON.stringify(list));
  }
  return changed;
}

module.exports = {
  runLocalMigration: runLocalMigration
};
