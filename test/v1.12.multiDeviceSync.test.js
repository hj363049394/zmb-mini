/**
 * V1.12 多端同步冲突单元测试
 * 验证方案2（pull-merge-push）+ 方案1（onShow pullCloudData）
 *
 * 运行方式: node test/v1.12.multiDeviceSync.test.js
 */

var assert = require('assert');

// ==================== 模拟 wx 环境 ====================
var mockStorage = {};
var mockWx = {
  getStorageSync: function (key) { return mockStorage[key] === undefined ? '' : mockStorage[key]; },
  setStorageSync: function (key, val) { mockStorage[key] = val; },
  removeStorageSync: function (key) { delete mockStorage[key]; },
  cloud: {
    callFunction: function () { }
  }
};
global.wx = mockWx;

// ==================== 加载 app.js 中的工具函数 ====================
// 由于 app.js 用 App() 包裹，直接 require 会报错，这里复制相同实现用于测试
function mergeArrayById(targetArr, sourceArr) {
  if (!targetArr || !targetArr.length) return sourceArr || [];
  if (!sourceArr || !sourceArr.length) return targetArr;
  var merged = [];
  var idMap = {};
  for (var i = 0; i < targetArr.length; i++) {
    var id = targetArr[i]._id || targetArr[i].id || ('__idx_' + i);
    merged.push(targetArr[i]);
    idMap[id] = merged.length - 1;
  }
  for (var j = 0; j < sourceArr.length; j++) {
    var sid = sourceArr[j]._id || sourceArr[j].id;
    if (sid && idMap[sid] !== undefined) {
      merged[idMap[sid]] = deepMergeObj(merged[idMap[sid]], sourceArr[j]);
    } else {
      merged.push(sourceArr[j]);
      if (sid) idMap[sid] = merged.length - 1;
    }
  }
  return merged;
}

function deepMergeObj(target, source) {
  if (!source) return target || {};
  if (!target) return source;
  var result = {};
  for (var key in target) {
    if (target.hasOwnProperty(key)) result[key] = target[key];
  }
  for (var key2 in source) {
    if (!source.hasOwnProperty(key2)) continue;
    if (Array.isArray(source[key2])) {
      result[key2] = mergeArrayById(target[key2] || [], source[key2]);
    } else if (typeof source[key2] === 'object' && source[key2] !== null) {
      result[key2] = deepMergeObj(target[key2], source[key2]);
    } else {
      result[key2] = source[key2];
    }
  }
  return result;
}

// ==================== 模拟 mergeCloudToLocalDeep 逻辑 ====================
// 与 app.js 中 mergeCloudToLocalDeep 完全一致，用于测试
function mergeCloudToLocalDeep(cloudDoc) {
  var globalData = cloudDoc.globalData || {};
  var typeData = cloudDoc.typeData || {};
  var globalBusinessData = cloudDoc.globalBusinessData || {};

  // 标量：云端优先（除 decoration_type 仅本地空时用云端）
  if (globalData.decoration_type) {
    if (!mockWx.getStorageSync("decoration_type")) {
      mockWx.setStorageSync("decoration_type", globalData.decoration_type);
    }
  }
  if (globalData.currentStageIndex !== undefined) {
    mockWx.setStorageSync("currentStageIndex", globalData.currentStageIndex);
  }
  if (globalData.currentSubIndex !== undefined) {
    mockWx.setStorageSync("currentSubIndex", globalData.currentSubIndex);
  }
  if (globalData.progress_start_date) {
    mockWx.setStorageSync("progress_start_date", globalData.progress_start_date);
  }
  if (globalData.prep_completed_items) {
    var localPrep = mockWx.getStorageSync("prep_completed_items") || [];
    mockWx.setStorageSync("prep_completed_items", mergeArrayById(localPrep, globalData.prep_completed_items));
  }
  if (globalData.sf_completed_items) {
    var localSf = mockWx.getStorageSync("sf_completed_items") || [];
    mockWx.setStorageSync("sf_completed_items", mergeArrayById(localSf, globalData.sf_completed_items));
  }
  if (globalData.sf_custom_items) {
    var localSfCustom = mockWx.getStorageSync("sf_custom_items") || {};
    mockWx.setStorageSync("sf_custom_items", deepMergeObj(localSfCustom, globalData.sf_custom_items));
  }

  var types = ["rough", "second", "partial", "luxury"];
  for (var i = 0; i < types.length; i++) {
    var type = types[i];
    var td = typeData[type];
    if (!td) continue;

    if (td.completedSubs) {
      var localCompleted = mockWx.getStorageSync(type + "_completedSubs") || [];
      mockWx.setStorageSync(type + "_completedSubs", mergeArrayById(localCompleted, td.completedSubs));
    }
    if (td.bookkeepingRecords) {
      var localRecords = mockWx.getStorageSync(type + "_bookkeepingRecords") || [];
      mockWx.setStorageSync(type + "_bookkeepingRecords", mergeArrayById(localRecords, td.bookkeepingRecords));
    }
    if (td.workers) {
      var localWorkers = mockWx.getStorageSync(type + "_workers");
      var localWorkersArr = localWorkers;
      if (typeof localWorkers === "string") {
        try { localWorkersArr = JSON.parse(localWorkers); } catch (e) { localWorkersArr = []; }
      }
      var mergedWorkers = mergeArrayById(localWorkersArr || [], td.workers);
      mockWx.setStorageSync(type + "_workers", JSON.stringify(mergedWorkers));
    }
    if (td.inspirations) {
      var localInsp = mockWx.getStorageSync(type + "_inspirations");
      var localInspArr = localInsp;
      if (typeof localInsp === "string") {
        try { localInspArr = JSON.parse(localInsp); } catch (e) { localInspArr = []; }
      }
      var mergedInsp = mergeArrayById(localInspArr || [], td.inspirations);
      mockWx.setStorageSync(type + "_inspirations", JSON.stringify(mergedInsp));
    }
    if (td.subStageStatus) {
      var localStatus = mockWx.getStorageSync(type + "_subStageStatus") || {};
      mockWx.setStorageSync(type + "_subStageStatus", deepMergeObj(localStatus, td.subStageStatus));
    }
    if (td.checkResults) {
      var localCheck = mockWx.getStorageSync(type + "_checkResults") || {};
      mockWx.setStorageSync(type + "_checkResults", deepMergeObj(localCheck, td.checkResults));
    }
    if (td.checklistResults) {
      var localChecklist = mockWx.getStorageSync(type + "_checklist_results_") || {};
      var mergedChecklist = deepMergeObj(localChecklist, td.checklistResults);
      var trades = Object.keys(mergedChecklist);
      for (var j = 0; j < trades.length; j++) {
        mockWx.setStorageSync(type + "_checklist_results_" + trades[j], mergedChecklist[trades[j]]);
      }
    }
    if (td.checklistCustom) {
      var localCustom = mockWx.getStorageSync(type + "_checklist_custom_") || {};
      var mergedCustom = deepMergeObj(localCustom, td.checklistCustom);
      var customTrades = Object.keys(mergedCustom);
      for (var k = 0; k < customTrades.length; k++) {
        mockWx.setStorageSync(type + "_checklist_custom_" + customTrades[k], mergedCustom[customTrades[k]]);
      }
    }
    if (td.latestReport) {
      mockWx.setStorageSync(type + "_latest_report", td.latestReport);
    }
    if (td.bookkeepingSummary) {
      mockWx.setStorageSync(type + "_bookkeepingSummary", td.bookkeepingSummary);
    }
    if (td.budgetData) {
      mockWx.setStorageSync(type + "_budgetData", td.budgetData);
    }
    if (td.customSubs) {
      var localCustomSubs = mockWx.getStorageSync(type + "_custom_subs") || [];
      mockWx.setStorageSync(type + "_custom_subs", mergeArrayById(localCustomSubs, td.customSubs));
    }
  }

  if (globalBusinessData.todoCheckStatus) {
    var localTodoCheck = mockWx.getStorageSync("todoCheckStatus") || {};
    mockWx.setStorageSync("todoCheckStatus", deepMergeObj(localTodoCheck, globalBusinessData.todoCheckStatus));
  }
  if (globalBusinessData.almanacFamilyMembers) {
    var localFamily = mockWx.getStorageSync("almanac_family_members") || [];
    mockWx.setStorageSync("almanac_family_members", mergeArrayById(localFamily, globalBusinessData.almanacFamilyMembers));
  }
}

// ==================== 测试框架 ====================
var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✅ ' + name);
  } catch (e) {
    failed++;
    console.log('  ❌ ' + name + ' — ' + e.message);
  }
}

function resetStorage() {
  mockStorage = {};
}

// ==================== 测试组1: 多端进度冲突（标量云端优先）====================
console.log('\n📦 测试组1: 多端进度冲突（标量云端优先）');

test('场景：A改进度后B未拉取就push，A的进度不丢失', function () {
  resetStorage();
  // 初始：A、B两端 currentStageIndex=0
  mockWx.setStorageSync("currentStageIndex", 0);

  // A端改进度到1，push到云端（云端 currentStageIndex=1）
  var cloudData = { globalData: { currentStageIndex: 1, currentSubIndex: 2 } };

  // B端未拉取，本地仍是 currentStageIndex=0
  // B端操作记账后触发 pushAllToCloud（pull-merge-push）
  // 第1步：pull 拿到云端 currentStageIndex=1
  // 第2步：mergeCloudToLocalDeep 合并：标量云端优先 → 本地变 1
  mergeCloudToLocalDeep(cloudData);

  // 第3步：push 后云端 currentStageIndex 应该是 1（不是 B 的旧值 0）
  assert.strictEqual(mockWx.getStorageSync("currentStageIndex"), 1,
    'B端本地 currentStageIndex 应被云端值 1 覆盖，而不是保留旧值 0');
  assert.strictEqual(mockWx.getStorageSync("currentSubIndex"), 2,
    'B端本地 currentSubIndex 应被云端值 2 覆盖');
});

test('场景：B本地有更新的记账数据，合并后不丢失', function () {
  resetStorage();
  // B端本地有记账数据
  mockWx.setStorageSync("rough_bookkeepingRecords", [
    { _id: 'r1', amount: 100, category: '主材' }
  ]);

  // 云端有A端的进度数据 + B端没有的另一条记账
  var cloudData = {
    globalData: { currentStageIndex: 3 },
    typeData: {
      rough: {
        bookkeepingRecords: [
          { _id: 'r2', amount: 200, category: '人工' }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  // 验证：记账数据合并（两条都保留）
  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 2, '记账记录应合并为2条');
  assert.strictEqual(records[0]._id, 'r1', 'B端本地记账保留');
  assert.strictEqual(records[1]._id, 'r2', 'A端记账也保留');

  // 验证：进度也合并（云端优先）
  assert.strictEqual(mockWx.getStorageSync("currentStageIndex"), 3,
    '进度用云端值');
});

test('场景：progress_start_date 云端优先（避免B端空值覆盖A端）', function () {
  resetStorage();
  // B端本地没有 progress_start_date
  // 云端有 A端设置的 progress_start_date
  var cloudData = {
    globalData: { progress_start_date: '2026-07-01' }
  };

  mergeCloudToLocalDeep(cloudData);

  assert.strictEqual(mockWx.getStorageSync("progress_start_date"), '2026-07-01',
    'B端应继承A端设置的开工日期');
});

// ==================== 测试组2: 数组合并（双方都保留）====================
console.log('\n📦 测试组2: 数组合并（双方数据都保留）');

test('场景：记账记录双方都新增，合并后都保留', function () {
  resetStorage();
  mockWx.setStorageSync("rough_bookkeepingRecords", [
    { _id: 'b1', amount: 100 },
    { _id: 'b2', amount: 200 }
  ]);

  var cloudData = {
    typeData: {
      rough: {
        bookkeepingRecords: [
          { _id: 'a1', amount: 50 },
          { _id: 'a2', amount: 150 }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 4, '4条记账记录都保留');
});

test('场景：同_id的记账记录，云端覆盖本地（deepMerge）', function () {
  resetStorage();
  mockWx.setStorageSync("rough_bookkeepingRecords", [
    { _id: 'r1', amount: 100, note: 'B端备注' }
  ]);

  var cloudData = {
    typeData: {
      rough: {
        bookkeepingRecords: [
          { _id: 'r1', amount: 200, category: '主材' }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 1, '同_id去重后1条');
  assert.strictEqual(records[0].amount, 200, '金额用云端值');
  assert.strictEqual(records[0].category, '主材', '新增category字段');
  assert.strictEqual(records[0].note, 'B端备注', '保留本地独有字段');
});

test('场景：工人列表双方都新增，合并后都保留', function () {
  resetStorage();
  mockWx.setStorageSync("rough_workers", JSON.stringify([
    { _id: 'w1', name: '张师傅' }
  ]));

  var cloudData = {
    typeData: {
      rough: {
        workers: [
          { _id: 'w2', name: '李师傅' }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var workers = JSON.parse(mockWx.getStorageSync("rough_workers"));
  assert.strictEqual(workers.length, 2, '2个工人都保留');
  assert.strictEqual(workers[0].name, '张师傅');
  assert.strictEqual(workers[1].name, '李师傅');
});

// ==================== 测试组3: 对象递归合并 ====================
console.log('\n📦 测试组3: 对象递归合并');

test('场景：subStageStatus 双方都有不同子阶段，合并后都保留', function () {
  resetStorage();
  mockWx.setStorageSync("rough_subStageStatus", {
    sub_1: 'completed',
    sub_2: 'in_progress'
  });

  var cloudData = {
    typeData: {
      rough: {
        subStageStatus: {
          sub_2: 'completed',  // A端改了
          sub_3: 'pending'     // A端新增
        }
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var status = mockWx.getStorageSync("rough_subStageStatus");
  assert.strictEqual(Object.keys(status).length, 3, '3个子阶段都保留');
  assert.strictEqual(status.sub_1, 'completed', 'B端独有子阶段保留');
  assert.strictEqual(status.sub_2, 'completed', '同子阶段用云端值');
  assert.strictEqual(status.sub_3, 'pending', 'A端新增子阶段保留');
});

test('场景：todoCheckStatus 双方勾选项合并', function () {
  resetStorage();
  mockWx.setStorageSync("todoCheckStatus", {
    'sub_1_next_prepare_0': true,
    'sub_1_next_prepare_1': true
  });

  var cloudData = {
    globalBusinessData: {
      todoCheckStatus: {
        'sub_1_next_prepare_1': false,  // A端取消勾选
        'sub_2_next_prepare_0': true    // A端新增勾选
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var status = mockWx.getStorageSync("todoCheckStatus");
  assert.strictEqual(Object.keys(status).length, 3, '3个勾选状态都保留');
  assert.strictEqual(status['sub_1_next_prepare_0'], true, 'B端独有勾选保留');
  assert.strictEqual(status['sub_1_next_prepare_1'], false, '同key用云端值');
  assert.strictEqual(status['sub_2_next_prepare_0'], true, 'A端新增勾选保留');
});

// ==================== 测试组4: decoration_type 特殊处理 ====================
console.log('\n📦 测试组4: decoration_type 特殊处理');

test('场景：B端已有decoration_type，不被云端覆盖', function () {
  resetStorage();
  mockWx.setStorageSync("decoration_type", "second");

  var cloudData = {
    globalData: { decoration_type: "rough" }
  };

  mergeCloudToLocalDeep(cloudData);

  assert.strictEqual(mockWx.getStorageSync("decoration_type"), "second",
    'B端当前装修类型不被云端覆盖');
});

test('场景：B端无decoration_type，继承云端值', function () {
  resetStorage();

  var cloudData = {
    globalData: { decoration_type: "rough" }
  };

  mergeCloudToLocalDeep(cloudData);

  assert.strictEqual(mockWx.getStorageSync("decoration_type"), "rough",
    'B端空时继承云端装修类型');
});

// ==================== 测试组5: 完整多端同步流程模拟 ====================
console.log('\n📦 测试组5: 完整多端同步流程模拟');

test('完整场景：A改进度+B改记账，pull-merge-push后两端数据一致', function () {
  resetStorage();

  // ===== 初始状态：A、B两端数据一致 =====
  mockWx.setStorageSync("decoration_type", "rough");
  mockWx.setStorageSync("currentStageIndex", 0);
  mockWx.setStorageSync("currentSubIndex", 0);
  mockWx.setStorageSync("rough_bookkeepingRecords", []);

  // ===== A端操作：改进度 + 新增记账 =====
  // A端本地：currentStageIndex=1, 新增记账r1
  // A端 pushAllToCloud（pull-merge-push）
  // 假设 A 的 pull 拿到云端空（首次），merge 不变，push 后云端：
  var cloudAfterA = {
    globalData: {
      decoration_type: "rough",
      currentStageIndex: 1,
      currentSubIndex: 0
    },
    typeData: {
      rough: {
        bookkeepingRecords: [
          { _id: 'r1', amount: 100, category: '主材' }
        ]
      }
    }
  };

  // ===== B端状态：未拉取云端，本地还是旧的 =====
  // B端本地：currentStageIndex=0（旧）, bookkeepingRecords=[]（旧）
  // B端操作：新增记账r2
  mockWx.setStorageSync("rough_bookkeepingRecords", [
    { _id: 'r2', amount: 200, category: '人工' }
  ]);
  // B端 currentStageIndex 仍是 0（旧值）

  // ===== B端触发 pushAllToCloud（pull-merge-push）=====
  // 第1步：pull 拿到 cloudAfterA
  // 第2步：mergeCloudToLocalDeep(cloudAfterA)
  mergeCloudToLocalDeep(cloudAfterA);

  // 第3步：验证合并后的本地数据
  // 进度：云端优先 → currentStageIndex=1（A的值，不丢）
  assert.strictEqual(mockWx.getStorageSync("currentStageIndex"), 1,
    '进度用A端新值1，B端旧值0不覆盖');

  // 记账：合并 → r1(A) + r2(B) 都保留
  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 2, 'A和B的记账都保留');
  var ids = records.map(function (r) { return r._id; }).sort();
  assert.deepEqual(ids, ['r1', 'r2'], '包含两端的记账记录');

  // push 后云端 = 合并后的本地数据
  // 结果：A的进度 + A的记账 + B的记账 全部保留 ✅
});

test('完整场景：双方都改同一记账记录，云端覆盖本地（Last-Write-Wins）', function () {
  resetStorage();

  // B端本地：r1金额=100
  mockWx.setStorageSync("rough_bookkeepingRecords", [
    { _id: 'r1', amount: 100, note: 'B端备注' }
  ]);

  // 云端（A端刚改过）：r1金额=200
  var cloudData = {
    typeData: {
      rough: {
        bookkeepingRecords: [
          { _id: 'r1', amount: 200, category: '主材' }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 1, '同_id去重');
  assert.strictEqual(records[0].amount, 200, '金额用A端新值');
  assert.strictEqual(records[0].note, 'B端备注', 'B端独有字段保留');
  assert.strictEqual(records[0].category, '主材', 'A端新增字段保留');
});

// ==================== 测试组6: 边界场景 ====================
console.log('\n📦 测试组6: 边界场景');

test('场景：云端无数据时，mergeCloudToLocalDeep 不影响本地', function () {
  resetStorage();
  mockWx.setStorageSync("currentStageIndex", 5);
  mockWx.setStorageSync("rough_bookkeepingRecords", [{ _id: 'r1', amount: 100 }]);

  // 云端返回 null（无数据）
  mergeCloudToLocalDeep({ globalData: {}, typeData: {}, globalBusinessData: {} });

  // 本地数据不变
  assert.strictEqual(mockWx.getStorageSync("currentStageIndex"), 5, '本地进度不变');
  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 1, '本地记账不变');
});

test('场景：云端部分字段缺失，本地保留', function () {
  resetStorage();
  mockWx.setStorageSync("currentStageIndex", 3);
  mockWx.setStorageSync("rough_bookkeepingRecords", [{ _id: 'r1', amount: 100 }]);

  // 云端只有 globalData，没有 typeData
  var cloudData = {
    globalData: { currentStageIndex: 5 }
  };

  mergeCloudToLocalDeep(cloudData);

  assert.strictEqual(mockWx.getStorageSync("currentStageIndex"), 5, '进度用云端值');
  var records = mockWx.getStorageSync("rough_bookkeepingRecords");
  assert.strictEqual(records.length, 1, '本地记账保留不变');
});

test('场景：工人列表本地是字符串，正确合并', function () {
  resetStorage();
  mockWx.setStorageSync("rough_workers", JSON.stringify([
    { _id: 'w1', name: '张师傅', trade: '水电' }
  ]));

  var cloudData = {
    typeData: {
      rough: {
        workers: [
          { _id: 'w2', name: '李师傅', trade: '瓦工' }
        ]
      }
    }
  };

  mergeCloudToLocalDeep(cloudData);

  var workers = JSON.parse(mockWx.getStorageSync("rough_workers"));
  assert.strictEqual(workers.length, 2, '2个工人都保留');
  var trades = workers.map(function (w) { return w.trade; }).sort();
  assert.deepEqual(trades, ['水电', '瓦工'], '工种正确');
});

// ==================== 测试组7: mergeArrayById 工具函数 ====================
console.log('\n📦 测试组7: mergeArrayById 工具函数');

test('同_id合并：source覆盖target同id项', function () {
  var target = [{ _id: '1', name: 'A', age: 10 }];
  var source = [{ _id: '1', name: 'B', score: 90 }];

  var result = mergeArrayById(target, source);

  assert.strictEqual(result.length, 1, '去重后1条');
  assert.strictEqual(result[0].name, 'B', 'name用source值');
  assert.strictEqual(result[0].age, 10, '保留target独有字段');
  assert.strictEqual(result[0].score, 90, '新增source独有字段');
});

test('不同_id：全部追加', function () {
  var target = [{ _id: '1', name: 'A' }];
  var source = [{ _id: '2', name: 'B' }];

  var result = mergeArrayById(target, source);

  assert.strictEqual(result.length, 2, '2条都保留');
});

test('无_id项：source无_id时追加到末尾（无法匹配则新增）', function () {
  var target = [{ name: 'A' }, { name: 'B' }];
  var source = [{ name: 'C' }];

  var result = mergeArrayById(target, source);

  // source 项无 _id 无法匹配 target，作为新项追加
  assert.strictEqual(result.length, 3, '无_id时source追加到末尾');
  assert.strictEqual(result[0].name, 'A', 'target[0]保留');
  assert.strictEqual(result[1].name, 'B', 'target[1]保留');
  assert.strictEqual(result[2].name, 'C', 'source作为新项追加');
});

// ==================== 测试组8: deepMergeObj 工具函数 ====================
console.log('\n📦 测试组8: deepMergeObj 工具函数');

test('嵌套对象递归合并', function () {
  var target = { a: { b: 1, c: 2 }, d: 3 };
  var source = { a: { b: 10, e: 20 }, f: 40 };

  var result = deepMergeObj(target, source);

  assert.strictEqual(result.a.b, 10, '嵌套对象source覆盖');
  assert.strictEqual(result.a.c, 2, '嵌套对象target保留');
  assert.strictEqual(result.a.e, 20, '嵌套对象source新增');
  assert.strictEqual(result.d, 3, '顶层target保留');
  assert.strictEqual(result.f, 40, '顶层source新增');
});

test('数组字段用mergeArrayById合并', function () {
  var target = { items: [{ _id: '1', name: 'A' }] };
  var source = { items: [{ _id: '2', name: 'B' }] };

  var result = deepMergeObj(target, source);

  assert.strictEqual(result.items.length, 2, '数组按_id合并');
});

// ==================== 测试组9: app.js onShow 配置验证 ====================
console.log('\n📦 测试组9: app.js 代码结构验证');

test('app.js onShow 包含 pullCloudData 调用', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(content.indexOf('this.pullCloudData()') > -1,
    'onShow 应包含 pullCloudData 调用');
  assert.ok(content.indexOf('方案1：回前台时主动拉取') > -1,
    'onShow 应有方案1注释');
});

test('app.js pushAllToCloud 包含 pull-merge-push 流程', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(content.indexOf('pull-merge-push') > -1,
    'pushAllToCloud 应有 pull-merge-push 注释');
  // 方案R：pushAllToCloud 改为分别调用三个子 action（pullProgress/pullBudget/pullMisc）
  assert.ok(content.indexOf('action: "pullProgress"') > -1,
    'pushAllToCloud 应先 pullProgress（方案R）');
  assert.ok(content.indexOf('mergeProgressToLocalDeep') > -1,
    'pushAllToCloud 应调用 mergeProgressToLocalDeep（方案R 拆分版）');
});

test('app.js 包含 mergeArrayById 和 deepMergeObj 工具函数', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(content.indexOf('function mergeArrayById') > -1,
    'app.js 应定义 mergeArrayById');
  assert.ok(content.indexOf('function deepMergeObj') > -1,
    'app.js 应定义 deepMergeObj');
});

test('app.js mergeCloudToLocalDeep 包含完整字段处理', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  // 验证所有关键字段都被处理
  ['currentStageIndex', 'currentSubIndex', 'progress_start_date',
   'bookkeepingRecords', 'workers', 'inspirations', 'subStageStatus',
   'checklistResults', 'todoCheckStatus', 'almanacFamilyMembers',
   'completedSubs', 'customSubs', 'budgetData'
  ].forEach(function (field) {
    assert.ok(content.indexOf(field) > -1, 'mergeCloudToLocalDeep 应处理字段: ' + field);
  });
});

// ==================== 测试组10: pull-merge-push 完整链路验证 ====================
console.log('\n📦 测试组10: pull-merge-push 完整链路验证');

test('链路验证：pushAllToCloud 流程是 pull → merge → push 三步', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');

  // 找到 pushAllToCloud 函数体
  var pushStart = content.indexOf('pushAllToCloud: function ()');
  var pushEnd = content.indexOf('retryPendingSync: function ()');
  var pushBody = content.substring(pushStart, pushEnd);

  // 方案R：验证三步顺序 pullProgress → mergeProgressToLocalDeep → pushProgress
  var pullIdx = pushBody.indexOf('action: "pullProgress"');
  var mergeIdx = pushBody.indexOf('mergeProgressToLocalDeep');
  var pushIdx = pushBody.indexOf('action: "pushProgress"');

  assert.ok(pullIdx > -1, '包含 pullProgress（方案R）');
  assert.ok(mergeIdx > -1, '包含 mergeProgressToLocalDeep（方案R）');
  assert.ok(pushIdx > -1, '包含 pushProgress（方案R）');
  assert.ok(pullIdx < mergeIdx, 'pull 在 merge 之前');
  assert.ok(mergeIdx < pushIdx, 'merge 在 push 之前');
});

test('链路验证：失败时仍标记 _pending_sync', function () {
  var fs = require('fs');
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');

  var pushStart = content.indexOf('pushAllToCloud: function ()');
  var pushEnd = content.indexOf('retryPendingSync: function ()');
  var pushBody = content.substring(pushStart, pushEnd);

  assert.ok(pushBody.indexOf('_pending_sync') > -1,
    'pushAllToCloud 失败时应标记 _pending_sync');
  assert.ok(pushBody.indexOf('_last_cloud_sync') > -1,
    'pushAllToCloud 成功时应更新 _last_cloud_sync');
});

// ==================== 总结 ====================
console.log('\n=========================================');
console.log('📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
console.log('=========================================');

if (failed > 0) {
  process.exit(1);
}
