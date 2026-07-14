/**
 * 装明白 V1.14.1 客户端 mergeProgressToLocalDeep 时间戳合并测试
 * 运行方式: node test/v1.14.1.clientMergeProgress.test.js
 *
 * 覆盖修复点：
 * - 客户端 subStageStatus 按时间戳合并（替代 V1.14 的"本地优先"策略）
 * - 解决"第三个人加入家庭组后进行中进度未同步"的问题
 * - 保持"防 pull-merge-push 自覆盖"能力（本地刚修改不被云端旧数据覆盖）
 * - 历史数据兼容（双方都无时间戳按优先级合并）
 */

var assert = require('assert');

// ========== 从 app.js 复制的纯函数（与客户端逻辑保持一致） ==========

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

// ========== 测试用例 ==========

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    failed++;
    console.log('  ✗ ' + name);
    console.log('    ' + e.message);
  }
}

console.log('\n=== V1.14.1 客户端时间戳合并测试 ===\n');

// --- 核心场景：第三个人加入家庭组后进行中进度同步 ---

console.log('核心场景：第三个人加入家庭组后进度同步');

test('C本地pending(旧) + 云端in_progress(新) → 应同步为in_progress', function () {
  var localStatus = { sub_wg: 'pending' };
  var cloudStatus = { sub_wg: 'in_progress' };
  var localUpdated = { sub_wg: 1000 };  // C的旧时间戳
  var cloudUpdated = { sub_wg: 2000 };  // A刚修改的时间戳
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_wg, 'in_progress', '应同步家人的in_progress');
});

test('C本地completed(旧) + 云端in_progress(新) → 应同步为in_progress', function () {
  // 即使本地是completed，如果家人最新修改为in_progress（回退操作），也应同步
  var localStatus = { sub_wg: 'completed' };
  var cloudStatus = { sub_wg: 'in_progress' };
  var localUpdated = { sub_wg: 1000 };
  var cloudUpdated = { sub_wg: 2000 };
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_wg, 'in_progress', '应同步家人最新的in_progress');
});

test('C全新加入(本地空) + 云端有多个状态 → 应全部同步', function () {
  var localStatus = {};
  var cloudStatus = { sub_sd: 'completed', sub_wg: 'in_progress', sub_fs: 'completed' };
  var localUpdated = {};
  var cloudUpdated = { sub_sd: 1000, sub_wg: 2000, sub_fs: 1500 };
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'completed');
  assert.strictEqual(merged.sub_wg, 'in_progress');
  assert.strictEqual(merged.sub_fs, 'completed');
});

test('只同步一个completed但不同步in_progress的bug场景', function () {
  // 模拟用户报告的场景：水电瓦工阶段，只同步了completed，没同步in_progress
  // C本地有部分旧状态（水电=pending，无时间戳），云端有家人的最新状态
  var localStatus = { sub_sd: 'pending', sub_wg: 'pending' };
  var cloudStatus = { sub_sd: 'completed', sub_wg: 'in_progress' };
  var localUpdated = {};  // C本地无时间戳（历史数据）
  var cloudUpdated = { sub_sd: 1000, sub_wg: 2000 };  // 家人有时间戳
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  // 一方有时间戳 → 有时间戳的优先
  assert.strictEqual(merged.sub_sd, 'completed', '水电应同步为completed');
  assert.strictEqual(merged.sub_wg, 'in_progress', '瓦工应同步为in_progress');
});

// --- 防自覆盖场景（V1.14原始问题不能回归） ---

console.log('\n防自覆盖场景：pull-merge-push 中本地刚修改不被覆盖');

test('本地刚改为pending(新) + 云端in_progress(旧) → 保留本地pending', function () {
  var localStatus = { sub_sd: 'pending' };
  var cloudStatus = { sub_sd: 'in_progress' };
  var localUpdated = { sub_sd: 2000 };  // 本地刚修改
  var cloudUpdated = { sub_sd: 1000 };  // 云端旧数据
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'pending', '应保留本地刚修改的pending');
});

test('本地刚改为completed(新) + 云端in_progress(旧) → 保留本地completed', function () {
  var localStatus = { sub_sd: 'completed' };
  var cloudStatus = { sub_sd: 'in_progress' };
  var localUpdated = { sub_sd: 2000 };
  var cloudUpdated = { sub_sd: 1000 };
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'completed', '应保留本地刚修改的completed');
});

test('本地刚回退为pending(新) + 云端completed(旧) → 保留本地pending', function () {
  var localStatus = { sub_sd: 'pending' };
  var cloudStatus = { sub_sd: 'completed' };
  var localUpdated = { sub_sd: 3000 };
  var cloudUpdated = { sub_sd: 1000 };
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'pending', '回退操作应保留');
});

// --- 时间戳相等场景 ---

console.log('\n时间戳相等场景');

test('本地和云端时间戳相等 → 保留本地', function () {
  var localStatus = { sub_sd: 'pending' };
  var cloudStatus = { sub_sd: 'completed' };
  var localUpdated = { sub_sd: 1000 };
  var cloudUpdated = { sub_sd: 1000 };
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'pending', '时间戳相等时保留本地');
});

// --- 历史数据兼容（双方都无时间戳） ---

console.log('\n历史数据兼容：双方都无时间戳按优先级合并');

test('双方都无时间戳 + 云端completed > 本地pending → 取completed', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'pending' }, { sub_sd: 'completed' }, {}, {}
  );
  assert.strictEqual(merged.sub_sd, 'completed');
});

test('双方都无时间戳 + 本地in_progress > 云端pending → 取in_progress', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'in_progress' }, { sub_sd: 'pending' }, {}, {}
  );
  assert.strictEqual(merged.sub_sd, 'in_progress');
});

test('双方都无时间戳 + 相同状态 → 保持不变', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'in_progress' }, { sub_sd: 'in_progress' }, {}, {}
  );
  assert.strictEqual(merged.sub_sd, 'in_progress');
});

// --- 一方有时间戳场景 ---

console.log('\n一方有时间戳场景');

test('本地无时间戳 + 云端有时间戳 → 用云端', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'pending' }, { sub_sd: 'in_progress' },
    {}, { sub_sd: 1000 }
  );
  assert.strictEqual(merged.sub_sd, 'in_progress');
});

test('本地有时间戳 + 云端无时间戳 → 保留本地', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'completed' }, { sub_sd: 'pending' },
    { sub_sd: 1000 }, {}
  );
  assert.strictEqual(merged.sub_sd, 'completed');
});

// --- 时间戳合并 ---

console.log('\n时间戳合并（取较大值）');

test('时间戳取较大值', function () {
  var merged = mergeSubStageUpdatedAtMap(
    { sub_sd: 1000, sub_wg: 2000 },
    { sub_sd: 1500, sub_wg: 1000 }
  );
  assert.strictEqual(merged.sub_sd, 1500);
  assert.strictEqual(merged.sub_wg, 2000);
});

test('时间戳合并 - 本地空', function () {
  var merged = mergeSubStageUpdatedAtMap({}, { sub_sd: 1000 });
  assert.strictEqual(merged.sub_sd, 1000);
});

test('时间戳合并 - 云端空', function () {
  var merged = mergeSubStageUpdatedAtMap({ sub_sd: 1000 }, {});
  assert.strictEqual(merged.sub_sd, 1000);
});

// --- 多子阶段混合场景 ---

console.log('\n多子阶段混合场景');

test('多子阶段混合：部分本地新、部分云端新、部分历史数据', function () {
  var localStatus = {
    sub_sd: 'pending',       // 本地刚取消（时间戳新）
    sub_fs: 'completed',     // 历史（无时间戳）
    sub_wg: 'pending',       // 本地旧（时间戳旧）
    sub_mg: 'in_progress'    // 本地有云端无
  };
  var cloudStatus = {
    sub_sd: 'in_progress',   // 云端旧（被本地取消覆盖）
    sub_fs: 'pending',       // 历史（无时间戳，优先级低于completed）
    sub_wg: 'in_progress',   // 云端新（家人刚改）
    sub_yq: 'completed'      // 云端有本地无
  };
  var localUpdated = { sub_sd: 3000, sub_wg: 1000 };
  var cloudUpdated = { sub_sd: 1000, sub_wg: 2000 };

  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);

  assert.strictEqual(merged.sub_sd, 'pending', '本地刚取消，保留pending');
  assert.strictEqual(merged.sub_fs, 'completed', '历史数据按优先级，completed胜出');
  assert.strictEqual(merged.sub_wg, 'in_progress', '家人刚改为in_progress，同步');
  assert.strictEqual(merged.sub_mg, 'in_progress', '本地有云端无，保留');
  assert.strictEqual(merged.sub_yq, 'completed', '云端有本地无，同步');
});

// --- 端到端：三人家庭组 ---

console.log('\n端到端：三人家庭组场景');

test('A和B有进度，C加入后应同步全部进度', function () {
  // A的云端数据：水电completed, 瓦工in_progress
  // B的云端数据（通过之前同步已合并）：水电completed, 瓦工in_progress
  // C本地：空（全新加入）
  // 服务端mergeFamilyProgress已合并A+B → 返回给C的数据
  var cloudDataForC = {
    sub_sd: 'completed',
    sub_wg: 'in_progress'
  };
  var cloudUpdatedForC = {
    sub_sd: 1000,
    sub_wg: 2000
  };

  // C本地为空
  var merged = mergeSubStageStatusByTimestamp({}, cloudDataForC, {}, cloudUpdatedForC);
  assert.strictEqual(merged.sub_sd, 'completed', 'C应同步水电completed');
  assert.strictEqual(merged.sub_wg, 'in_progress', 'C应同步瓦工in_progress');
});

test('C本地有旧状态，加入后应被家人新状态覆盖', function () {
  // C本地有自己的旧进度（还没加入家庭组时的）
  var cLocalStatus = { sub_sd: 'pending', sub_wg: 'pending' };
  var cLocalUpdated = { sub_sd: 500, sub_wg: 500 };  // C的旧时间戳

  // 服务端合并A+B后返回给C的数据
  var cloudMerged = { sub_sd: 'completed', sub_wg: 'in_progress' };
  var cloudMergedUpdated = { sub_sd: 1000, sub_wg: 2000 };

  var merged = mergeSubStageStatusByTimestamp(cLocalStatus, cloudMerged, cLocalUpdated, cloudMergedUpdated);
  assert.strictEqual(merged.sub_sd, 'completed', 'C应同步水电completed');
  assert.strictEqual(merged.sub_wg, 'in_progress', 'C应同步瓦工in_progress');
});

test('C加入后自己修改了某子阶段，不被家人旧数据覆盖', function () {
  // C加入后，自己把sub_mg改为in_progress
  var cLocalStatus = { sub_sd: 'completed', sub_wg: 'in_progress', sub_mg: 'in_progress' };
  var cLocalUpdated = { sub_sd: 1000, sub_wg: 2000, sub_mg: 5000 };  // sub_mg是C刚改的

  // 触发同步，云端返回的数据（sub_mg还是旧的pending）
  var cloudData = { sub_sd: 'completed', sub_wg: 'in_progress', sub_mg: 'pending' };
  var cloudUpdated = { sub_sd: 1000, sub_wg: 2000, sub_mg: 1000 };

  var merged = mergeSubStageStatusByTimestamp(cLocalStatus, cloudData, cLocalUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_mg, 'in_progress', 'C刚改的in_progress应保留');
  assert.strictEqual(merged.sub_sd, 'completed', '其他状态正常同步');
});

// --- 边界情况 ---

console.log('\n边界情况');

test('双方都空', function () {
  var merged = mergeSubStageStatusByTimestamp({}, {}, {}, {});
  assert.strictEqual(Object.keys(merged).length, 0);
});

test('undefined值处理', function () {
  var merged = mergeSubStageStatusByTimestamp(
    undefined, { sub_sd: 'completed' }, undefined, { sub_sd: 1000 }
  );
  assert.strictEqual(merged.sub_sd, 'completed');
});

test('null值处理', function () {
  var merged = mergeSubStageStatusByTimestamp(
    null, { sub_sd: 'completed' }, null, { sub_sd: 1000 }
  );
  assert.strictEqual(merged.sub_sd, 'completed');
});

test('未知状态值不崩溃', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_x: 'unknown_status' }, { sub_x: 'completed' }, {}, {}
  );
  assert.strictEqual(merged.sub_x, 'completed', '未知状态优先级为0，completed胜出');
});

// --- 回归测试：V1.14原始测试场景 ---

console.log('\n回归测试：V1.14原始场景');

test('A取消in_progress为pending，B的旧in_progress不覆盖（核心场景）', function () {
  // A刚取消（时间戳新），B的旧数据（时间戳旧）
  var localStatus = { sub_sd: 'pending' };       // A的本地（刚取消）
  var cloudStatus = { sub_sd: 'in_progress' };   // B的旧数据
  var localUpdated = { sub_sd: 2000 };            // A刚修改
  var cloudUpdated = { sub_sd: 1000 };            // B的旧数据
  var merged = mergeSubStageStatusByTimestamp(localStatus, cloudStatus, localUpdated, cloudUpdated);
  assert.strictEqual(merged.sub_sd, 'pending', 'A的取消应保留');
});

test('历史数据首次合并（双方都无时间戳）按优先级', function () {
  var merged = mergeSubStageStatusByTimestamp(
    { sub_sd: 'in_progress' }, { sub_sd: 'completed' }, {}, {}
  );
  assert.strictEqual(merged.sub_sd, 'completed', 'completed优先级高');
});

// ========== 结果 ==========

console.log('\n=== 测试结果 ===');
console.log('通过: ' + passed + ' / ' + (passed + failed));
if (failed > 0) {
  console.log('失败: ' + failed);
  process.exit(1);
} else {
  console.log('全部通过 ✓');
}
