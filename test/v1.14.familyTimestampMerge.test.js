/**
 * 装明白 V1.14 家庭组进度时间戳合并单元测试
 * 运行方式: node test/v1.14.familyTimestampMerge.test.js
 *
 * 覆盖修复点：
 * - mergeSubStageStatus: 按时间戳合并（最新修改为准）
 * - mergeSubStageStatus: 无时间戳回退优先级合并（历史数据/首次合并）
 * - mergeSubStageUpdatedAt: 时间戳取较大值
 * - mergeFamilyProgress: 端到端家庭组进度合并
 * - mergeFamilyProgress: family_joined_at 过滤加入前 pending（V1.14.1 核心）
 * - A取消子阶段后B的in_progress不覆盖A的pending（核心场景）
 * - 历史数据兼容（无时间戳按优先级）
 */

var assert = require('assert');

// ========== 从源码复制的纯函数（与 cloudfunctions/sync/index.js 保持一致） ==========

var STATUS_PRIORITY = { completed: 3, in_progress: 2, pending: 1 };

function mergeSubStageStatus(target, source, targetUpdated, sourceUpdated) {
  if (!target) return source || {};
  if (!source) return target;
  targetUpdated = targetUpdated || {};
  sourceUpdated = sourceUpdated || {};

  var merged = {};
  var allKeys = {};
  for (var k in target) { if (target.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in source) { if (source.hasOwnProperty(k2)) allKeys[k2] = true; }

  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var tVal = target[key];
    var sVal = source[key];
    var tTime = targetUpdated[key] || 0;
    var sTime = sourceUpdated[key] || 0;

    if (tVal === undefined && sVal !== undefined) {
      merged[key] = sVal;
    } else if (sVal === undefined && tVal !== undefined) {
      merged[key] = tVal;
    } else if (tTime === 0 && sTime === 0) {
      // 双方都无时间戳（历史数据/首次合并）→ 按优先级合并
      var tPri = STATUS_PRIORITY[tVal] || 0;
      var sPri = STATUS_PRIORITY[sVal] || 0;
      merged[key] = sPri > tPri ? sVal : tVal;
    } else {
      // 有时间戳 → 最新修改为准
      merged[key] = sTime > tTime ? sVal : tVal;
    }
  }
  return merged;
}

function mergeSubStageUpdatedAt(target, source) {
  target = target || {};
  source = source || {};
  var merged = {};
  var allKeys = {};
  for (var k in target) { if (target.hasOwnProperty(k)) allKeys[k] = true; }
  for (var k2 in source) { if (source.hasOwnProperty(k2)) allKeys[k2] = true; }
  for (var key in allKeys) {
    if (!allKeys.hasOwnProperty(key)) continue;
    var t = target[key] || 0;
    var s = source[key] || 0;
    merged[key] = Math.max(t, s);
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
    console.log('  ✅ ' + name);
  } catch (e) {
    failed++;
    console.log('  ❌ ' + name + ' — ' + e.message);
  }
}

// ========== 测试组 ==========

console.log('\n📦 测试组1: 核心场景 — A取消子阶段不被B覆盖');

test('A取消(pending,t=1000) + B仍是in_progress(t=900) → 保留A的pending', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending' },          // A本人（刚取消）
    { sub_001: 'in_progress' },       // B家人（旧状态）
    { sub_001: 1000 },                // A时间戳
    { sub_001: 900 }                  // B时间戳
  );
  assert.strictEqual(result.sub_001, 'pending', 'A的pending应保留');
});

test('B pullProgress: B(in_progress,t=900) + A(pending,t=1000) → B也变pending', function () {
  // 从B的视角：B是target，A是source
  var result = mergeSubStageStatus(
    { sub_001: 'in_progress' },       // B本人（旧状态）
    { sub_001: 'pending' },           // A家人（刚取消）
    { sub_001: 900 },                 // B时间戳
    { sub_001: 1000 }                 // A时间戳
  );
  assert.strictEqual(result.sub_001, 'pending', 'B应同步为pending，数据一致');
});

test('A标记完成(completed,t=1100) + B仍是in_progress(t=900) → 合并为completed', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'completed' },
    { sub_001: 'in_progress' },
    { sub_001: 1100 },
    { sub_001: 900 }
  );
  assert.strictEqual(result.sub_001, 'completed', 'A的completed应保留');
});

test('B后来取消(pending,t=1200) + A已完成(completed,t=1100) → 合并为pending（不保护completed）', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'completed' },          // A
    { sub_001: 'pending' },            // B（后来取消）
    { sub_001: 1100 },                 // A时间戳
    { sub_001: 1200 }                  // B时间戳更新
  );
  assert.strictEqual(result.sub_001, 'pending', '按最新修改为准，不保护completed');
});


console.log('\n📦 测试组2: 历史数据兼容 — 无时间戳回退优先级合并');

test('双方都无时间戳：A=pending + B=in_progress → 按优先级取in_progress', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    {},   // 无时间戳
    {}    // 无时间戳
  );
  assert.strictEqual(result.sub_001, 'in_progress', '历史数据按优先级合并');
});

test('双方都无时间戳：A=completed + B=in_progress → 按优先级取completed', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'completed' },
    { sub_001: 'in_progress' },
    {},
    {}
  );
  assert.strictEqual(result.sub_001, 'completed', 'completed优先级最高');
});

test('双方都无时间戳：A=pending + B=completed → 按优先级取completed', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending' },
    { sub_001: 'completed' },
    {},
    {}
  );
  assert.strictEqual(result.sub_001, 'completed', '家人completed优先');
});


console.log('\n📦 测试组3: 一方有时间戳优先');

test('A有时间戳(pending,t=1000) + B无时间戳(in_progress) → A优先', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    { sub_001: 1000 },
    {}   // B无时间戳
  );
  assert.strictEqual(result.sub_001, 'pending', '有时间戳的优先');
});

test('A无时间戳(in_progress) + B有时间戳(pending,t=1000) → B优先', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'in_progress' },
    { sub_001: 'pending' },
    {},
    { sub_001: 1000 }
  );
  assert.strictEqual(result.sub_001, 'pending', '有时间戳的优先');
});


console.log('\n📦 测试组4: mergeSubStageUpdatedAt 时间戳合并');

test('取较大值：A(t=1000) + B(t=2000) → 2000', function () {
  var result = mergeSubStageUpdatedAt(
    { sub_001: 1000 },
    { sub_001: 2000 }
  );
  assert.strictEqual(result.sub_001, 2000, '取较大值');
});

test('单方有值：A(t=1000) + B(无) → 1000', function () {
  var result = mergeSubStageUpdatedAt(
    { sub_001: 1000 },
    {}
  );
  assert.strictEqual(result.sub_001, 1000, '保留有值的');
});

test('多key合并：保留所有key的最大值', function () {
  var result = mergeSubStageUpdatedAt(
    { sub_001: 1000, sub_002: 2000, sub_003: 500 },
    { sub_001: 1500, sub_002: 1000, sub_004: 3000 }
  );
  assert.strictEqual(result.sub_001, 1500, 'sub_001取较大值');
  assert.strictEqual(result.sub_002, 2000, 'sub_002取较大值');
  assert.strictEqual(result.sub_003, 500, 'sub_003保留A的');
  assert.strictEqual(result.sub_004, 3000, 'sub_004保留B的');
});


console.log('\n📦 测试组5: 边界情况');

test('target为空 → 返回source', function () {
  var result = mergeSubStageStatus(null, { sub_001: 'in_progress' }, null, { sub_001: 1000 });
  assert.deepStrictEqual(result, { sub_001: 'in_progress' });
});

test('source为空 → 返回target', function () {
  var result = mergeSubStageStatus({ sub_001: 'completed' }, null, { sub_001: 1000 }, null);
  assert.deepStrictEqual(result, { sub_001: 'completed' });
});

test('同一毫秒修改（极端情况）→ 保留target（本人优先）', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending' },
    { sub_001: 'in_progress' },
    { sub_001: 1000 },
    { sub_001: 1000 }   // 相同时间戳
  );
  assert.strictEqual(result.sub_001, 'pending', '相同时间戳保留target');
});

test('多子阶段混合场景', function () {
  var result = mergeSubStageStatus(
    { sub_001: 'pending', sub_002: 'completed', sub_003: 'in_progress' },
    { sub_001: 'in_progress', sub_002: 'pending', sub_003: 'completed' },
    { sub_001: 1000, sub_002: 0, sub_003: 900 },      // sub_002无时间戳
    { sub_001: 900, sub_002: 0, sub_003: 1100 }       // sub_002无时间戳
  );
  // sub_001: A时间新 → pending
  // sub_002: 双方无时间戳 → 按优先级 completed > pending → completed
  // sub_003: B时间新 → completed
  assert.strictEqual(result.sub_001, 'pending', 'sub_001 A时间新');
  assert.strictEqual(result.sub_002, 'completed', 'sub_002 无时间戳按优先级');
  assert.strictEqual(result.sub_003, 'completed', 'sub_003 B时间新');
});


console.log('\n📦 测试组6: 端到端 mergeFamilyProgress 模拟');

// 模拟 mergeFamilyProgress 的核心逻辑（简化版，只测 subStageStatus + subStageUpdatedAt）
// V1.14.1: 增加 selfFamilyJoinedAt 参数，过滤加入家庭组前的 pending
function simulateFamilyMerge(selfData, familyDataList, selfFamilyJoinedAt) {
  var mergedTypeData = JSON.parse(JSON.stringify(selfData.typeData || {}));

  // V1.14.1：清除本人加入家庭组前的 pending（时间戳 < family_joined_at）
  if (selfFamilyJoinedAt) {
    for (var jt in mergedTypeData) {
      if (!mergedTypeData.hasOwnProperty(jt)) continue;
      var jtd = mergedTypeData[jt];
      if (!jtd || !jtd.subStageStatus) continue;
      var jStatus = jtd.subStageStatus;
      var jUpdated = jtd.subStageUpdatedAt || {};
      var jChanged = false;
      for (var jKey in jStatus) {
        if (!jStatus.hasOwnProperty(jKey)) continue;
        if (jStatus[jKey] === 'pending') {
          var jTime = jUpdated[jKey] || 0;
          if (jTime && jTime < selfFamilyJoinedAt) {
            delete jStatus[jKey];
            delete jUpdated[jKey];
            jChanged = true;
          }
        }
      }
      if (jChanged) {
        jtd.subStageStatus = jStatus;
        jtd.subStageUpdatedAt = jUpdated;
      }
    }
  }

  for (var i = 0; i < familyDataList.length; i++) {
    var famData = familyDataList[i];
    if (!famData || !famData.typeData) continue;
    for (var typeKey in famData.typeData) {
      if (!famData.typeData.hasOwnProperty(typeKey)) continue;
      var selfTd = mergedTypeData[typeKey] || {};
      var famTd = famData.typeData[typeKey] || {};
      var mergedStatus = mergeSubStageStatus(selfTd.subStageStatus, famTd.subStageStatus, selfTd.subStageUpdatedAt, famTd.subStageUpdatedAt);
      var mergedUpdatedAt = mergeSubStageUpdatedAt(selfTd.subStageUpdatedAt, famTd.subStageUpdatedAt);
      mergedTypeData[typeKey] = mergedTypeData[typeKey] || {};
      mergedTypeData[typeKey].subStageStatus = mergedStatus;
      mergedTypeData[typeKey].subStageUpdatedAt = mergedUpdatedAt;
    }
  }
  return { typeData: mergedTypeData };
}

test('A取消 + B未取消 → A视角合并结果为pending', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 900 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'pending', 'A视角应为pending');
  assert.strictEqual(result.typeData.rough.subStageUpdatedAt.sub_001, 1000, '时间戳取较大值');
});

test('A取消 + B未取消 → B视角合并结果也为pending（数据一致）', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 900 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'pending', 'B视角也应为pending');
  assert.strictEqual(result.typeData.rough.subStageUpdatedAt.sub_001, 1000, '时间戳取较大值');
});

test('首次加入家庭组（无时间戳）→ 按优先级合并', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress', sub_002: 'pending' },
        subStageUpdatedAt: {}   // 无时间戳
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'completed', sub_002: 'in_progress' },
        subStageUpdatedAt: {}   // 无时间戳
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'completed', '优先级合并 completed > in_progress');
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_002, 'in_progress', '优先级合并 in_progress > pending');
});

test('三个成员家庭组：最新修改者获胜', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [
    {
      typeData: {
        rough: {
          subStageStatus: { sub_001: 'in_progress' },
          subStageUpdatedAt: { sub_001: 900 }
        }
      }
    },
    {
      typeData: {
        rough: {
          subStageStatus: { sub_001: 'completed' },
          subStageUpdatedAt: { sub_001: 1500 }   // C最新
        }
      }
    }
  ];
  // 先合并A+B
  var step1 = simulateFamilyMerge(selfData, [familyDataList[0]]);
  // 再合并A+B + C
  var result = simulateFamilyMerge({ typeData: step1.typeData }, [familyDataList[1]]);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'completed', 'C(t=1500)最新，应获胜');
  assert.strictEqual(result.typeData.rough.subStageUpdatedAt.sub_001, 1500, '时间戳取最大值');
});


console.log('\n📦 测试组7: 回归测试 — 原有功能不受影响');

test('无家庭组场景（familyDataList为空）→ 返回本人数据', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var result = simulateFamilyMerge(selfData, []);
  assert.deepStrictEqual(result.typeData.rough.subStageStatus, { sub_001: 'in_progress' }, '无家庭组返回本人数据');
});

test('不同装修类型的子阶段不互相干扰', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      },
      second: {
        subStageStatus: { sub_002: 'completed' },
        subStageUpdatedAt: { sub_002: 2000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 900 }
      }
      // second 类型家人没有
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'pending', 'rough类型按时间戳合并');
  assert.strictEqual(result.typeData.second.subStageStatus.sub_002, 'completed', 'second类型不受影响');
  assert.strictEqual(result.typeData.second.subStageUpdatedAt.sub_002, 2000, 'second时间戳不受影响');
});

test('家人有本人没有的子阶段 → 补充进来', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress', sub_002: 'completed' },
        subStageUpdatedAt: { sub_001: 900, sub_002: 1500 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_002, 'completed', '家人独有子阶段补充进来');
  assert.strictEqual(result.typeData.rough.subStageUpdatedAt.sub_002, 1500, '时间戳也补充进来');
});


console.log('\n📦 测试组8: V1.14.1 family_joined_at 过滤加入前 pending');

test('C加入前pending(t=1000) + joined_at=2000 + A/B的in_progress(t=800) → in_progress', function () {
  // 核心场景：C加入家庭组前水电=pending（时间戳比A/B新），加入后应同步A/B的in_progress
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 800 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'in_progress', '加入前pending被过滤，家人in_progress同步');
});

test('C加入前pending(t=1000) + joined_at=2000 + A/B的completed(t=800) → completed', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'completed' },
        subStageUpdatedAt: { sub_001: 800 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'completed', '加入前pending被过滤，家人completed同步');
});

test('C加入后主动取消pending(t=2500) + joined_at=2000 + A/B的in_progress(t=800) → pending', function () {
  // 加入后主动取消：pending时间戳 > joined_at，应保留
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 2500 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 800 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'pending', '加入后主动取消的pending应保留');
});

test('C的pending无时间戳 + joined_at=2000 + A/B的in_progress(t=800) → in_progress', function () {
  // 无时间戳的pending不被过滤，由后续优先级合并自然处理（pending < in_progress）
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: {}
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 800 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'in_progress', '无时间戳pending由优先级合并处理');
});

test('无family_joined_at（老用户/0值）→ 不过滤，按原逻辑合并', function () {
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending' },
        subStageUpdatedAt: { sub_001: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'in_progress' },
        subStageUpdatedAt: { sub_001: 800 }
      }
    }
  }];
  // 不传 selfFamilyJoinedAt
  var result = simulateFamilyMerge(selfData, familyDataList);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'pending', '无joined_at时按时间戳合并，本人pending保留');
});

test('完整场景：C只有开工准备completed，其他pending；A/B有拆改completed+水电in_progress', function () {
  // 用户报告的完整场景
  // C: 开工准备=completed(t=500), 拆改=pending(t=1000), 水电=pending(t=1000), 瓦工=pending(t=1000)
  // A/B: 开工准备=completed(t=800), 拆改=completed(t=900), 水电=in_progress(t=800), 瓦工=pending(t=700)
  // joined_at=2000
  // 预期: 开工准备=completed, 拆改=completed, 水电=in_progress, 瓦工=pending
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'completed', sub_002: 'pending', sub_003: 'pending', sub_004: 'pending' },
        subStageUpdatedAt: { sub_001: 500, sub_002: 1000, sub_003: 1000, sub_004: 1000 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'completed', sub_002: 'completed', sub_003: 'in_progress', sub_004: 'pending' },
        subStageUpdatedAt: { sub_001: 800, sub_002: 900, sub_003: 800, sub_004: 700 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'completed', '开工准备=completed');
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_002, 'completed', '拆改=completed（C的pending被过滤，A/B的completed同步）');
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_003, 'in_progress', '水电=in_progress（C的pending被过滤，A/B的in_progress同步）');
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_004, 'pending', '瓦工=pending（双方都是pending）');
});

test('C的completed/in_progress不被过滤（只过滤pending）', function () {
  // C的completed/in_progress时间戳 < joined_at，但不会被过滤（只过滤pending）
  // C的时间戳比家人新 → 合并后C的值保留
  var selfData = {
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'completed', sub_002: 'in_progress' },
        subStageUpdatedAt: { sub_001: 1500, sub_002: 1600 }
      }
    }
  };
  var familyDataList = [{
    typeData: {
      rough: {
        subStageStatus: { sub_001: 'pending', sub_002: 'pending' },
        subStageUpdatedAt: { sub_001: 800, sub_002: 800 }
      }
    }
  }];
  var result = simulateFamilyMerge(selfData, familyDataList, 2000);
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_001, 'completed', 'C的completed保留（未被过滤）');
  assert.strictEqual(result.typeData.rough.subStageStatus.sub_002, 'in_progress', 'C的in_progress保留（未被过滤）');
});


// ========== 测试报告 ==========
console.log('\n' + '='.repeat(60));
console.log('测试结论报告');
console.log('='.repeat(60));
console.log('通过: ' + passed + ' / ' + (passed + failed));
console.log('失败: ' + failed);
if (failed === 0) {
  console.log('\n✅ 全部测试通过');
  console.log('\n覆盖场景:');
  console.log('  1. 核心场景: A取消子阶段不被B覆盖（4个用例）');
  console.log('  2. 历史数据兼容: 无时间戳回退优先级合并（3个用例）');
  console.log('  3. 一方有时间戳优先（2个用例）');
  console.log('  4. mergeSubStageUpdatedAt 时间戳合并（3个用例）');
  console.log('  5. 边界情况: 空值/同毫秒/多子阶段混合（4个用例）');
  console.log('  6. 端到端 mergeFamilyProgress 模拟（4个用例）');
  console.log('  7. 回归测试: 原有功能不受影响（3个用例）');
  console.log('  8. V1.14.1 family_joined_at 过滤加入前 pending（7个用例）');
  console.log('\n业务逻辑一致性:');
  console.log('  ✅ 家庭组共同维护，任何人可改任何状态（不保护completed）');
  console.log('  ✅ 按最新修改为准，数据最终一致');
  console.log('  ✅ 历史数据首次合并按优先级，逐步建立时间戳');
  console.log('  ✅ 无家庭组场景不受影响');
  console.log('  ✅ 不同装修类型互不干扰');
  console.log('  ✅ V1.14.1: 加入前pending被过滤，加入后主动取消保留');
} else {
  console.log('\n❌ 有 ' + failed + ' 个测试失败');
  process.exit(1);
}
