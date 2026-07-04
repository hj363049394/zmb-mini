// stageMigration.js — stage_id 全局唯一化本地数据迁移
// 触发条件：本地存储的 stages_migration_version < stagesData.STAGES_VERSION
// 迁移范围：记账记录 / 预算数据 / 灵感图（按装修类型隔离存储）
// 迁移策略：backfill stage_id（按 stage 名通过 resolveStageIdByName 反查，含历史名映射）+
//           normalize 旧格式 stage_id（如 stage_1 → rough_stage_1）+
//           backfill sub_stage_id（按 category/sub 名匹配）
// todos 的 stage_id 由 todoStore.loadTodos 时的 normalizeTodoStageIds 处理，不在此处迁移
var stagesData = require('./stages.js');

// 执行本地数据迁移，返回是否有数据变更
function runLocalMigration() {
  var currentVersion = stagesData.STAGES_VERSION;
  var storedVersion = wx.getStorageSync('stages_migration_version') || '';
  if (storedVersion === currentVersion) return false;

  var types = ['rough', 'second', 'partial', 'luxury'];
  var changed = false;

  // 记账记录 / 灵感图 按装修类型隔离存储（type 前缀）
  for (var i = 0; i < types.length; i++) {
    var type = types[i];
    changed = migrateBookkeepingRecords(type) || changed;
    changed = migrateInspirations(type) || changed;
  }
  // 预算数据全局存储（无 type 前缀），按当前 decoration_type 迁移一次
  changed = migrateBudgetData() || changed;

  wx.setStorageSync('stages_migration_version', currentVersion);
  if (changed) {
    console.log('[stageMigration] 本地数据已迁移到 STAGES_VERSION=' + currentVersion);
  }
  return changed;
}

// 迁移记账记录：backfill stage_id + sub_stage_id，normalize 旧格式 stage_id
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
// 预算数据全局存储在 'budgetData'（无 type 前缀），按当前 decoration_type 的 stages 进行迁移
function migrateBudgetData() {
  var budget = wx.getStorageSync('budgetData');
  if (!budget || !budget.stageBudgets) return false;
  var type = wx.getStorageSync('decoration_type') || 'rough';
  var stages = stagesData.getStages(type);
  var legacyMap = stagesData.LEGACY_STAGE_NAME_TO_ID || {};
  var oldBudgets = budget.stageBudgets;
  var newBudgets = {};
  var newDisplay = budget.stageDisplay || {};
  var changed = false;

  for (var i = 0; i < stages.length; i++) {
    var stage = stages[i];
    // 优先按 stage_id 取；fallback 按 stage.name 取；最后按历史名取（反查 LEGACY_STAGE_NAME_TO_ID）
    var subBudgets = oldBudgets[stage.id];
    if (!subBudgets) subBudgets = oldBudgets[stage.name];
    if (!subBudgets) {
      // 反查历史名映射表，找映射到当前 stage.id 的旧名
      Object.keys(legacyMap).forEach(function (legacyName) {
        if (legacyMap[legacyName] === stage.id && oldBudgets[legacyName] && !subBudgets) {
          subBudgets = oldBudgets[legacyName];
        }
      });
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
    wx.setStorageSync('budgetData', budget);
  }
  return changed;
}

// 迁移灵感图：backfill stage_id（parent）+ sub_stage_id
// 灵感图的 stage 字段存的是 sub_stage_id（如 sub_yf），stageName 存的是子阶段名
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
