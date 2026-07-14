/**
 * 装明白 V1.14.1 客户端 mergeSubStageStatusByTimestamp 单元测试
 * 运行方式: node test/v1.14.1.clientMergeProgress.test.js
 *
 * 覆盖修复点：
 * - 核心场景：第三个人加入家庭组后，本地遗留 pending 被家人 in_progress/completed 同步
 * - 防自覆盖：pull-merge-push 中本地刚修改的状态不被云端旧数据覆盖
 * - 历史数据兼容：双方都无时间戳按优先级合并
 * - 一方有时间戳优先
 * - 时间戳相等保留本地
 * - 端到端三人家庭组场景
 */

var assert = require('assert');

// ========== 从 app.js 复制的纯函数（保持一致） ==========

var SUB_STATUS_PRIORITY = { completed: 3, in_progress: 2, pending: 1 };
function mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated) {
  localStatus = localStatus || {};
  cloudStatus = cloudStatus || {};
  localUpdated = localUpdated || {};
  cloudUpdated = cloudUpdated || {};

  var merged = {};
  var allKeys = {};
  for (var k in localStatus) { if (localStatus.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in cloudStatus) { if (cloudStatus.hasOwnProperty(k2)) allKeys[k2] = true; }

  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var lVal = localStatus[key];
    var cVal = cloudStatus[key];
    var lTime = localUpdated[key] || 0;
    var cTime = cloudUpdated[key] || 0;

    if (lVal === undefined && cVal !== undefined) {
      merged[key] = cVal;
    } else if (cVal === undefined && lVal !== undefined) {
      merged[key] = lVal;
    } else if (lTime === 0 && cTime === 0) {
      var lPri = SUB_STATUS_PRIORITY[lVal] || 0;
      var cPri = SUB_STATUS_PRIORITY[cVal] || 0;
      merged[key] = cPri > lPri ? cVal : lVal;
    } else {
      merged[key] = cTime > lTime ? cVal : lVal;
    }
  }
  return merged;
}

function mergeSubStageUpdatedAtMap(localUpdated, cloudUpdated) {
  localUpdated = localUpdated || {};
  cloudUpdated = cloudUpdated || {};
  var merged = {};
  var allKeys = {};
  for (var k in localUpdated) { if (localUpdated.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in cloudUpdated) { if (cloudUpdated.hasOwnProperty(k2)) allKeys[k2] = true; }
  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var l = localUpdated[key] || 0;
    var c = cloudUpdated[key] || 0;
    merged[key] = Math.max(l, c);
  }
  return merged;
}

// ========== 测试框架 ==========
var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    failed++;
    console.log('  ✗ ' + name + ' — ' + e.message);
  }
}

console.log('\n=== V1.14.1 客户端时间戳合并测试 ===\n');

// ========== 测试组1: 核心场景 — 第三人加入家庭组后进度同步 ==========

console.log('核心场景：第三个人加入家庭组后进度同步');

test('C本地pending(旧) + 云端in_progress(新) → 应同步为in_progress', function () {
  // C本地水电=pending(历史遗留, 旧时间戳)
  // 云端返回合并结果=in_progress(家人A/B的新状态, 时间戳较新)
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },          // 本地
    { sub_001: 'in_progress' },      // 云端
    { sub_001: 1000 },               // 本地时间戳(旧)
    { sub_001: 2000 }                // 云端时间戳(新)
  );
  assert.strictEqual(result.sub_001, 'in_progress', '应同步为in_progress');
});

test('C本地pending(旧) + 云端completed(新) → 应同步为completed', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'completed' },
    { sub_001: 1000 },
    { sub_001: 2000 }
  );
  assert.strictEqual(result.sub_001, 'completed', '应同步为completed');
});

test('C全新加入(本地空) + 云端有多个状态 → 应全部同步', function () {
  var result = mergeSubStageStatusByTimestamp(
    {},
    { sub_001: 'completed', sub_002: 'in_progress', sub_003: 'pending' },
    {},
    { sub_001: 1000, sub_002: 2000, sub_003: 3000 }
  );
  assert.strictEqual(result.sub_001, 'completed');
  assert.strictEqual(result.sub_002, 'in_progress');
  assert.strictEqual(result.sub_003, 'pending');
});

test('只同步一个completed但不同步in_progress的bug场景（V1.14本地优先导致的bug）', function () {
  // 用户报告场景：拆改(completed)同步了，水电(in_progress)没同步
  // V1.14本地优先策略下：本地有pending key → 云端in_progress被忽略
  // V1.14.1按时间戳合并：云端时间戳新 → 同步为in_progress
  var localStatus = {
    sub_001: 'pending',  // 拆改(本地pending，但completedSubs数组里有completed)
    sub_002: 'pending'   // 水电(本地pending，云端in_progress)
  };
  var cloudStatus = {
    sub_001: 'completed', // 拆改(云端completed)
    sub_002: 'in_progress' // 水电(云端in_progress)
  };
  var localUpdated = { sub_001: 500, sub_002: 500 };
  var cloudUpdated = { sub_001: 1000, sub_002: 1000 };
  var result = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(result.sub_001, 'completed', '拆改同步为completed');
  assert.strictEqual(result.sub_002, 'in_progress', '水电应同步为in_progress（V1.14本地优先会挡住，V1.14.1修复）');
});

// ========== 测试组2: 防自覆盖场景 ==========

console.log('\n防自覆盖场景：pull-merge-push 中本地刚修改不被覆盖');

test('本地刚改为pending(新) + 云端in_progress(旧) → 保留本地pending', function () {
  // pull-merge-push场景：本地刚取消开始，云端还是旧in_progress
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    { sub_001: 2000 },   // 本地时间戳新
    { sub_001: 1000 }    // 云端时间戳旧
  );
  assert.strictEqual(result.sub_001, 'pending', '本地刚改的应保留');
});

test('本地刚改为completed(新) + 云端in_progress(旧) → 保留本地completed', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'completed' },
    { sub_001: 'in_progress' },
    { sub_001: 2000 },
    { sub_001: 1000 }
  );
  assert.strictEqual(result.sub_001, 'completed', '本地completed应保留');
});

test('本地刚回退为pending(新) + 云端completed(旧) → 保留本地pending', function () {
  // 用户主动回退已完成 → completed变pending，本地时间戳新
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'completed' },
    { sub_001: 2000 },
    { sub_001: 1000 }
  );
  assert.strictEqual(result.sub_001, 'pending', '本地回退操作应保留');
});

// ========== 测试组3: 时间戳相等 ==========

console.log('\n时间戳相等场景');

test('本地和云端时间戳相等 → 保留本地', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    { sub_001: 1000 },
    { sub_001: 1000 }
  );
  assert.strictEqual(result.sub_001, 'pending', '相等时保留本地');
});

// ========== 测试组4: 历史数据兼容 ==========

console.log('\n历史数据兼容：双方都无时间戳按优先级合并');

test('双方都无时间戳 + 云端completed > 本地pending → 取completed', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'completed' },
    {},
    {}
  );
  assert.strictEqual(result.sub_001, 'completed', '按优先级completed > pending');
});

test('双方都无时间戳 + 本地in_progress > 云端pending → 取in_progress', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'in_progress' },
    { sub_001: 'pending' },
    {},
    {}
  );
  assert.strictEqual(result.sub_001, 'in_progress', '按优先级in_progress > pending');
});

test('双方都无时间戳 + 相同状态 → 保持不变', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'pending' },
    {},
    {}
  );
  assert.strictEqual(result.sub_001, 'pending');
});

// ========== 测试组5: 一方有时间戳 ==========

console.log('\n一方有时间戳场景');

test('本地无时间戳 + 云端有时间戳 → 用云端', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    {},
    { sub_001: 1000 }
  );
  assert.strictEqual(result.sub_001, 'in_progress', '有时间戳的优先');
});

test('本地有时间戳 + 云端无时间戳 → 保留本地', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'in_progress' },
    { sub_001: 'pending' },
    { sub_001: 1000 },
    {}
  );
  assert.strictEqual(result.sub_001, 'in_progress', '有时间戳的优先');
});

// ========== 测试组6: mergeSubStageUpdatedAtMap ==========

console.log('\n时间戳合并（取较大值）');

test('时间戳取较大值', function () {
  var result = mergeSubStageUpdatedAtMap(
    { sub_001: 1000 },
    { sub_001: 2000 }
  );
  assert.strictEqual(result.sub_001, 2000);
});

test('时间戳合并 - 本地空', function () {
  var result = mergeSubStageUpdatedAtMap(
    {},
    { sub_001: 2000 }
  );
  assert.strictEqual(result.sub_001, 2000);
});

test('时间戳合并 - 云端空', function () {
  var result = mergeSubStageUpdatedAtMap(
    { sub_001: 1000 },
    {}
  );
  assert.strictEqual(result.sub_001, 1000);
});

// ========== 测试组7: 多子阶段混合 ==========

console.log('\n多子阶段混合场景');

test('多子阶段混合：部分本地新、部分云端新、部分历史数据', function () {
  var localStatus = { sub_001: 'completed', sub_002: 'pending', sub_003: 'in_progress', sub_004: 'pending' };
  var cloudStatus = { sub_001: 'in_progress', sub_002: 'in_progress', sub_003: 'completed', sub_004: 'pending' };
  var localUpdated = { sub_001: 2000, sub_002: 500, sub_003: 1000, sub_004: 0 };
  var cloudUpdated = { sub_001: 1000, sub_002: 1500, sub_003: 2000, sub_004: 0 };
  var result = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  // sub_001: 本地(2000) > 云端(1000) → completed
  // sub_002: 本地(500) < 云端(1500) → in_progress（同步家人进度）
  // sub_003: 本地(1000) < 云端(2000) → completed（同步家人进度）
  // sub_004: 双方都无时间戳，相同状态 → pending
  assert.strictEqual(result.sub_001, 'completed', 'sub_001 本地新');
  assert.strictEqual(result.sub_002, 'in_progress', 'sub_002 云端新');
  assert.strictEqual(result.sub_003, 'completed', 'sub_003 云端新');
  assert.strictEqual(result.sub_004, 'pending', 'sub_004 无时间戳相同状态');
});

// ========== 测试组8: 端到端三人家庭组 ==========

console.log('\n端到端：三人家庭组场景');

test('A和B有进度，C加入后应同步全部进度', function () {
  // C视角：本地全是pending(旧)，云端是A/B合并结果
  var localStatus = { sub_001: 'pending', sub_002: 'pending', sub_003: 'pending' };
  var cloudStatus = { sub_001: 'completed', sub_002: 'completed', sub_003: 'in_progress' };
  var localUpdated = { sub_001: 100, sub_002: 100, sub_003: 100 };
  var cloudUpdated = { sub_001: 1000, sub_002: 1500, sub_003: 2000 };
  var result = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(result.sub_001, 'completed', '拆改同步');
  assert.strictEqual(result.sub_002, 'completed', '开工准备同步');
  assert.strictEqual(result.sub_003, 'in_progress', '水电同步');
});

test('C本地有旧状态，加入后应被家人新状态覆盖', function () {
  // C本地水电=in_progress(自己以前标的)，A/B后来改成completed
  var localStatus = { sub_001: 'in_progress' };
  var cloudStatus = { sub_001: 'completed' };
  var localUpdated = { sub_001: 1000 };
  var cloudUpdated = { sub_001: 2000 };
  var result = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(result.sub_001, 'completed', '应同步家人最新状态');
});

test('C加入后自己修改了某子阶段，不被家人旧数据覆盖', function () {
  // C加入后自己把sub_002标为completed(新时间戳)
  var localStatus = { sub_001: 'pending', sub_002: 'completed' };
  var cloudStatus = { sub_001: 'in_progress', sub_002: 'pending' };  // 云端sub_002是家人旧状态
  var localUpdated = { sub_001: 500, sub_002: 3000 };
  var cloudUpdated = { sub_001: 2000, sub_002: 1000 };
  var result = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(result.sub_001, 'in_progress', 'sub_001 同步家人进度');
  assert.strictEqual(result.sub_002, 'completed', 'sub_002 保留本人最新操作');
});

// ========== 测试组9: 边界情况 ==========

console.log('\n边界情况');

test('双方都空', function () {
  var result = mergeSubStageStatusByTimestamp({}, {}, {}, {});
  assert.deepStrictEqual(result, {});
});

test('undefined值处理', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'pending' },
    { sub_002: 'in_progress' },
    {},
    { sub_002: 1000 }
  );
  assert.strictEqual(result.sub_001, 'pending', '本地独有的保留');
  assert.strictEqual(result.sub_002, 'in_progress', '云端独有的补充');
});

test('null值处理', function () {
  var result = mergeSubStageStatusByTimestamp(null, null, null, null);
  assert.deepStrictEqual(result, {});
});

test('未知状态值不崩溃', function () {
  var result = mergeSubStageStatusByTimestamp(
    { sub_001: 'unknown_status' },
    { sub_001: 'in_progress' },
    {},
    {}
  );
  // 未知状态优先级为0，in_progress优先级为2 → 取in_progress
  assert.strictEqual(result.sub_001, 'in_progress');
});

// ========== 测试报告 ==========

console.log('\n=== 测试结果 ===');
console.log('通过: ' + passed + ' / ' + (passed + failed));
if (failed === 0) {
  console.log('全部通过 ✓');
  console.log('\n核心修复验证:');
  console.log('  ✓ 第三人加入家庭组后，本地遗留pending被家人in_progress/completed同步');
  console.log('  ✓ pull-merge-push防自覆盖：本地刚改的状态(新时间戳)不被云端旧数据覆盖');
  console.log('  ✓ 历史数据兼容：双方都无时间戳按优先级合并');
  console.log('  ✓ 时间戳相等保留本地（与云函数一致）');
  console.log('  ✓ 多子阶段混合场景正确处理');
} else {
  console.log('失败: ' + failed);
  process.exit(1);
}
