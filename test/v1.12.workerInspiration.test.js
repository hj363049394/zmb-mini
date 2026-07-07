/**
 * V1.12 工人合并 + 灵感图时间兜底 单元测试
 * 验证两个修复：
 *   1. inspiration/detail.js createTime 兜底链
 *   2. worker/index.js 云端list返回后合并本地独有项
 *
 * 运行方式: node test/v1.12.workerInspiration.test.js
 */

var assert = require('assert');
var fs = require('fs');

// ==================== 模拟 wx 环境 ====================
var mockStorage = {};
var mockWx = {
  getStorageSync: function (key) { return mockStorage[key] === undefined ? '' : mockStorage[key]; },
  setStorageSync: function (key, val) { mockStorage[key] = val; },
  removeStorageSync: function (key) { delete mockStorage[key]; }
};
global.wx = mockWx;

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

// ==================== 测试组1: 灵感图时间兜底 ====================
console.log('\n📦 测试组1: 灵感图时间兜底');

// 复刻 detail.js 的 formatTime 和兜底逻辑用于测试
function formatTime(ts) {
  var d = new Date(ts);
  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function fillRecordTime(record) {
  // 与 detail.js fillRecord 完全一致
  var createTime = record.createTime || record.updateTime || record.created_at;
  record.createTimeText = createTime ? formatTime(createTime) : '未知时间';
  var updateTime = record.updateTime || record.createTime || record.created_at;
  record.updateTimeText = updateTime ? formatTime(updateTime) : '未知时间';
}

test('场景1：有 createTime，正常显示', function () {
  var record = { createTime: 1719900000000 };
  fillRecordTime(record);
  assert.ok(record.createTimeText.indexOf('2024') > -1 || record.createTimeText.indexOf('2025') > -1 || record.createTimeText.indexOf('2026') > -1,
    'createTimeText 应为有效日期');
  assert.notStrictEqual(record.createTimeText, '未知时间', '不应是未知时间');
});

test('场景2：无 createTime 但有 updateTime，用 updateTime 兜底', function () {
  var record = { updateTime: 1719900000000 };
  fillRecordTime(record);
  assert.notStrictEqual(record.createTimeText, '未知时间',
    '无 createTime 但有 updateTime 时，不应显示未知时间');
  assert.ok(record.createTimeText.length > 5, 'createTimeText 应有内容');
});

test('场景3：无 createTime 但有 created_at（云数据库系统字段），用 created_at 兜底', function () {
  var record = { created_at: 1719900000000 };
  fillRecordTime(record);
  assert.notStrictEqual(record.createTimeText, '未知时间',
    '无 createTime 但有 created_at 时，不应显示未知时间');
});

test('场景4：完全无时间字段，显示"未知时间"', function () {
  var record = { title: '灵感图' };
  fillRecordTime(record);
  assert.strictEqual(record.createTimeText, '未知时间',
    '完全无时间字段时显示未知时间');
  assert.strictEqual(record.updateTimeText, '未知时间',
    '完全无时间字段时显示未知时间');
});

test('场景5：createTime=0（falsy），用 updateTime 兜底', function () {
  var record = { createTime: 0, updateTime: 1719900000000 };
  fillRecordTime(record);
  assert.notStrictEqual(record.createTimeText, '未知时间',
    'createTime=0 是 falsy，应用 updateTime 兜底');
});

test('场景6：孤儿灵感图（只有内容无时间字段）', function () {
  // 模拟孤儿认领回来的灵感图
  var record = {
    title: '从孤儿认领的灵感图',
    images: ['cloud://xxx.jpg'],
    stageName: '水电'
    // 完全无时间字段
  };
  fillRecordTime(record);
  assert.strictEqual(record.createTimeText, '未知时间', '孤儿灵感图显示未知时间');
});

// ==================== 测试组2: 工人合并逻辑 ====================
console.log('\n📦 测试组2: 工人合并逻辑');

// 复刻 worker/index.js loadWorkers 的合并逻辑
function mergeWorkersWithLocal(cloudList, localList) {
  // 与 worker/index.js 完全一致
  var localOnlyItems = localList.filter(function (localItem) {
    if (!localItem._id) return true;
    for (var i = 0; i < cloudList.length; i++) {
      if (cloudList[i]._id === localItem._id) return false;
    }
    return true;
  });
  var mergedList = cloudList.concat(localOnlyItems);
  mergedList.sort(function (a, b) {
    var ta = a.createTime || 0;
    var tb = b.createTime || 0;
    return tb - ta;
  });
  return mergedList;
}

test('场景1：B端本地新增未同步的工人，云端list返回后保留', function () {
  resetStorage();
  // B端本地有2个工人，其中worker2是本地新增（无_id）
  var localList = [
    { _id: 'cloud_1', name: 'A端工人', createTime: 1000 },
    { name: 'B端新增工人', createTime: 2000 }  // 无_id，本地新增
  ];

  // 云端list返回只有 A 端的工人
  var cloudList = [
    { _id: 'cloud_1', name: 'A端工人', createTime: 1000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 2, '合并后2个工人都保留');
  // 验证 B 端新增工人没丢
  var hasBWorker = merged.some(function (w) { return w.name === 'B端新增工人'; });
  assert.ok(hasBWorker, 'B端新增工人保留');
});

test('场景2：B端本地_id工人云端没有，保留', function () {
  resetStorage();
  var localList = [
    { _id: 'local_1', name: 'B端本地工人', createTime: 1000 },
    { _id: 'cloud_2', name: 'A端工人', createTime: 2000 }
  ];

  // 云端list返回只有 cloud_2（A端刚push上去的）
  var cloudList = [
    { _id: 'cloud_2', name: 'A端工人', createTime: 2000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 2, '合并后2个工人都保留');
  var hasLocalWorker = merged.some(function (w) { return w._id === 'local_1'; });
  assert.ok(hasLocalWorker, 'B端本地_id工人保留');
});

test('场景3：双方都有同一工人（同_id），云端覆盖本地', function () {
  resetStorage();
  var localList = [
    { _id: 'w1', name: 'B端旧名字', createTime: 1000 }
  ];

  var cloudList = [
    { _id: 'w1', name: 'A端新名字', createTime: 2000 }  // A端改过名字
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 1, '同_id去重后1条');
  assert.strictEqual(merged[0].name, 'A端新名字', '用云端值（A端改的）');
});

test('场景4：A端和B端各自新增不同工人，合并后都保留', function () {
  resetStorage();
  var localList = [
    { _id: 'cloud_a', name: 'A端工人', createTime: 1000 },
    { name: 'B端新增工人', createTime: 2000 }  // B端本地新增
  ];

  // 云端有 A 端的工人 + A 端刚新增的另一个
  var cloudList = [
    { _id: 'cloud_a', name: 'A端工人', createTime: 1000 },
    { _id: 'cloud_b', name: 'A端新增工人2', createTime: 3000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 3, '3个工人都保留');
  // 验证按 createTime 降序
  assert.ok(merged[0].createTime >= merged[1].createTime, '按 createTime 降序');
});

test('场景5：云端返回空，本地全部保留', function () {
  resetStorage();
  var localList = [
    { _id: 'w1', name: '工人1', createTime: 1000 },
    { name: '本地新增', createTime: 2000 }
  ];

  var cloudList = [];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 2, '云端空时本地全部保留');
});

test('场景6：本地为空，云端全部保留', function () {
  resetStorage();
  var localList = [];

  var cloudList = [
    { _id: 'w1', name: '工人1', createTime: 1000 },
    { _id: 'w2', name: '工人2', createTime: 2000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 2, '本地空时云端全部保留');
});

test('场景7：无 createTime 的工人参与合并', function () {
  resetStorage();
  var localList = [
    { name: '无时间工人' }  // 无_id 也无 createTime
  ];

  var cloudList = [
    { _id: 'w1', name: '云端工人', createTime: 1000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  assert.strictEqual(merged.length, 2, '无时间工人也保留');
});

// ==================== 测试组3: 代码结构验证 ====================
console.log('\n📦 测试组3: 代码结构验证');

test('inspiration/detail.js 包含 createTime 兜底链', function () {
  var content = fs.readFileSync('./miniprogram/pages/inspiration/detail.js', 'utf8');
  assert.ok(content.indexOf('record.createTime || record.updateTime || record.created_at') > -1,
    'detail.js 应包含 createTime 兜底链');
  assert.ok(content.indexOf('未知时间') > -1,
    'detail.js 应显示"未知时间"作为兜底');
});

test('worker/index.js 调用 worker 云函数 list（不再调 pullCloudData）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // 调用 worker 云函数 list（workers 已拆分到独立集合）
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'worker/index.js 应调用 worker 云函数 list');
  assert.ok(content.indexOf('action: \'list\'') > -1,
    'worker/index.js 应有 worker list action');
  // 不再调用 pullCloudData（workers 不再通过 user_data 同步）
  assert.ok(content.indexOf('app.pullCloudData()') === -1,
    'worker/index.js 不应再调用 pullCloudData');
});

test('worker/index.js loadLocalWorkers 按 createTime 降序排序', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf('sort') > -1,
    'loadLocalWorkers 应有排序');
  assert.ok(content.indexOf('tb - ta') > -1,
    '应按 createTime 降序');
});

test('worker/index.js loadWorkers 调用 worker 云函数 list（不再调 pullCloudData）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // loadWorkers 调用 worker 云函数 list（不再调 pullCloudData）
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'worker/index.js 通过 worker 云函数 list 同步');
  assert.ok(content.indexOf('app.pullCloudData()') === -1,
    'worker/index.js 不应再调用 pullCloudData');
});

// ==================== 测试组4: 完整多端场景模拟 ====================
console.log('\n📦 测试组4: 完整多端场景模拟');

test('完整场景：A端新增工人→B端加载→B端本地新增不丢', function () {
  resetStorage();

  // ===== 初始：B端本地有工人w1 =====
  var localList = [
    { _id: 'w1', name: '张师傅', createTime: 1000 }
  ];
  mockWx.setStorageSync('rough_workers', JSON.stringify(localList));

  // ===== A端新增工人w2，pushAllToCloud 到云端 =====
  // B端打开工人页面，loadWorkers 调用 worker 云函数 list
  // 云端返回 A 端新增的 w2 + 原有的 w1
  var cloudList = [
    { _id: 'w1', name: '张师傅', createTime: 1000 },
    { _id: 'w2', name: '李师傅', createTime: 2000 }  // A端新增
  ];

  // ===== B端本地还有个未同步的新增工人（无_id）=====
  localList.push({ name: '王师傅', createTime: 3000 });
  mockWx.setStorageSync('rough_workers', JSON.stringify(localList));

  // ===== B端 loadWorkers 合并逻辑 =====
  var parsed = JSON.parse(mockWx.getStorageSync('rough_workers'));
  var merged = mergeWorkersWithLocal(cloudList, parsed);

  // ===== 验证：3个工人都保留 =====
  assert.strictEqual(merged.length, 3, '3个工人都保留');
  var names = merged.map(function (w) { return w.name; }).sort();
  assert.deepEqual(names, ['张师傅', '李师傅', '王师傅'], '3个工人名字都在');
});

test('完整场景：B端换设备后加载工人页面', function () {
  resetStorage();

  // ===== B端换设备，本地无数据 =====
  var localList = [];
  mockWx.setStorageSync('rough_workers', JSON.stringify(localList));

  // ===== 云端有 A 端pushAllToCloud 上去的工人 =====
  // 注意：这里模拟的是 worker 云函数 list 返回的数据
  // V1.12 后 worker 数据也会通过 pushAllToCloud 同步到 user_data
  var cloudList = [
    { _id: 'w1', name: '张师傅', createTime: 1000 },
    { _id: 'w2', name: '李师傅', createTime: 2000 }
  ];

  var merged = mergeWorkersWithLocal(cloudList, localList);

  // ===== 验证：B端换设备后能看到云端工人 =====
  assert.strictEqual(merged.length, 2, '换设备后能看到云端工人');
  var names = merged.map(function (w) { return w.name; }).sort();
  assert.deepEqual(names, ['张师傅', '李师傅'], '工人名字正确');
});

// ==================== 测试组5: 不影响方案K验证 ====================
console.log('\n📦 测试组5: 不影响方案K验证');

test('worker/index.js loadWorkers 同步链路：loadLocalWorkers → worker 云函数 list', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');

  // 验证关键链路：loadLocalWorkers 快速显示本地 → worker 云函数 list 拉取云端 → 合并刷新
  var idxLoadLocal = content.indexOf('that.loadLocalWorkers()');
  var idxList = content.indexOf("callCloudFunction('worker'");

  assert.ok(idxLoadLocal > -1, '包含 loadLocalWorkers 快速显示本地数据');
  assert.ok(idxList > -1, '包含 worker 云函数 list 拉取云端');
  assert.ok(idxLoadLocal < idxList, '先 loadLocalWorkers 再调 worker 云函数 list');
  // 不再调用 pullCloudData（workers 已拆分到独立集合）
  assert.ok(content.indexOf('app.pullCloudData()') === -1,
    '不再调用 pullCloudData（workers 不再通过 user_data 同步）');
});

test('inspiration/detail.js 修改不影响其他字段处理', function () {
  var content = fs.readFileSync('./miniprogram/pages/inspiration/detail.js', 'utf8');

  // 验证 fillRecord 仍处理其他字段
  assert.ok(content.indexOf('record.stageName = stageName') > -1,
    '仍处理 stageName');
  assert.ok(content.indexOf('record.images = record.images || []') > -1,
    '仍处理 images');
  assert.ok(content.indexOf('this.setData') > -1,
    '仍调用 setData');
});

// ==================== 测试组6: 灵感图独立集合 + _openid 正确性验证 ====================
console.log('\n📦 测试组6: 灵感图独立集合 + _openid 正确性验证');

test('sync 云函数不再包含 inspirations_data 相关代码', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.strictEqual(content.indexOf('inspirations_data'), -1,
    'sync 云函数不应再引用 inspirations_data 集合');
  assert.strictEqual(content.indexOf('pullInspirations'), -1,
    'sync 云函数不应再包含 pullInspirations');
  assert.strictEqual(content.indexOf('pushInspirations'), -1,
    'sync 云函数不应再包含 pushInspirations');
});

test('sync 云函数 pushAll 新建分支写入 _openid', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(content.indexOf('_openid: openid') > -1,
    'pushAll 新建分支必须手动写 _openid（避免孤儿）');
});

test('sync 云函数 方案N 不再需要剥离 inspirations（user_data 已拆分为 3 集合）', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  // 方案N：user_data 已拆分为 progress_data/budget_data/misc_data 三个独立集合
  // 三个集合均不包含 inspirations 字段，无需 fieldsToStrip 剥离逻辑
  assert.strictEqual(content.indexOf('fieldsToStrip'), -1,
    '方案N 已移除 fieldsToStrip（不再需要剥离逻辑）');
  assert.strictEqual(content.indexOf('fieldsToStripPush'), -1,
    '方案N 已移除 fieldsToStripPush');
  // inspirations 始终由 inspiration 云函数独立管理，sync 云函数不直接操作 inspirations 集合
  assert.strictEqual(content.indexOf("db.collection('inspirations')"), -1,
    'sync 云函数不应直接操作 inspirations 集合（由 inspiration 云函数管理）');
});

test('app.js 不再包含 pushInspirationsToCloud/pullInspirationsFromCloud', function () {
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  assert.strictEqual(content.indexOf('pushInspirationsToCloud'), -1,
    'app.js 不应再包含 pushInspirationsToCloud');
  assert.strictEqual(content.indexOf('pullInspirationsFromCloud'), -1,
    'app.js 不应再包含 pullInspirationsFromCloud');
});

test('app.js collectAllLocalData/applyCloudDataToLocal/mergeCloudToLocalDeep 剥离 inspirations', function () {
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  // collectAllLocalData/applyCloudDataToLocal 通过注释说明 inspirations 已拆分到 inspiration 云函数
  assert.ok(content.indexOf('inspirations → inspiration 云函数') > -1,
    'collectAllLocalData/applyCloudDataToLocal 应注释说明 inspirations 已拆分');
  // mergeCloudToLocalDeep 不合并 inspirations（注释掉合并逻辑）
  assert.ok(content.indexOf('// if (td.inspirations)') > -1,
    'mergeCloudToLocalDeep 应注释掉 inspirations 合并');
});

test('inspiration 云函数 add 写入 _openid（避免孤儿）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var addIdx = content.indexOf('async function addInspiration');
  assert.ok(addIdx > -1, '包含 addInspiration 函数');
  var addSection = content.substring(addIdx, addIdx + 500);
  assert.ok(addSection.indexOf('_openid: openid') > -1,
    'inspiration 云函数 add 必须写 _openid');
});

test('inspiration 页面不再调用 pushInspirationsToCloud', function () {
  var files = [
    './miniprogram/pages/inspiration/add.js',
    './miniprogram/pages/inspiration/index.js',
    './miniprogram/pages/inspiration/detail.js'
  ];
  for (var i = 0; i < files.length; i++) {
    var content = fs.readFileSync(files[i], 'utf8');
    assert.strictEqual(content.indexOf('pushInspirationsToCloud'), -1,
      files[i] + ' 不应再调用 pushInspirationsToCloud');
  }
});

test('inspiration 页面仍通过 inspiration 云函数同步', function () {
  var addContent = fs.readFileSync('./miniprogram/pages/inspiration/add.js', 'utf8');
  assert.ok(addContent.indexOf("callCloudFunction('inspiration'") > -1,
    'add.js 仍通过 inspiration 云函数同步');
  var indexContent = fs.readFileSync('./miniprogram/pages/inspiration/index.js', 'utf8');
  assert.ok(indexContent.indexOf("callCloudFunction('inspiration'") > -1,
    'index.js 仍通过 inspiration 云函数同步');
});

test('user 云函数 login 写入 _openid（方案K 核心）', function () {
  var content = fs.readFileSync('./cloudfunctions/user/index.js', 'utf8');
  assert.ok(content.indexOf('_openid: openid') > -1,
    'user 云函数 login 必须写 _openid（避免 users 集合孤儿）');
});

// ==================== 测试组7: 方案M 一次性迁移清理 + 认领功能不受影响 ====================
console.log('\n📦 测试组7: 方案M 一次性迁移清理 + 认领功能不受影响');

test('inspiration 云函数包含 migrateFromUserData 函数', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  assert.ok(content.indexOf('async function migrateFromUserData') > -1,
    '应包含 migrateFromUserData 函数');
  assert.ok(content.indexOf('方案M') > -1,
    '应包含方案M 注释说明');
});

test('migrateFromUserData 在 list 末尾调用（认领逻辑之后）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var listIdx = content.indexOf('async function listInspirations');
  assert.ok(listIdx > -1, '包含 listInspirations 函数');
  var listSection = content.substring(listIdx, listIdx + 3500);

  // 验证调用顺序：localIds 认领 → 按 _openid 查询 → migrateFromUserData
  var claimIdx = listSection.indexOf('精准认领孤儿记录');
  var queryIdx = listSection.indexOf("where({ _openid: openid })");
  var migrateIdx = listSection.indexOf('migrateFromUserData(openid');

  assert.ok(claimIdx > -1, 'list 应包含 localIds 认领逻辑');
  assert.ok(queryIdx > -1, 'list 应按 _openid 查询');
  assert.ok(migrateIdx > -1, 'list 应调用 migrateFromUserData');
  assert.ok(claimIdx < queryIdx, '认领在查询之前');
  assert.ok(queryIdx < migrateIdx, '查询在迁移之前（迁移不影响认领）');
});

test('migrateFromUserData 迁移无副本的数据（带 _openid，避免孤儿）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var migrateIdx = content.indexOf('async function migrateFromUserData');
  var migrateSection = content.substring(migrateIdx, migrateIdx + 3000);

  // 验证：检查已有副本（避免重复迁移）
  assert.ok(migrateSection.indexOf('existingIds[item._id]') > -1,
    '应检查已有 _id 副本，避免重复迁移');
  // 验证：迁移时带 _openid
  assert.ok(migrateSection.indexOf('_openid: openid') > -1,
    '迁移时必须带 _openid（避免产生新孤儿）');
  // 验证：迁移后从 user_data 删除 inspirations 字段
  assert.ok(migrateSection.indexOf('_.remove()') > -1,
    '迁移后应从 user_data 删除 inspirations 字段（清理历史数据）');
});

test('migrateFromUserData 安全性：迁移失败时不删除 user_data 数据', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var migrateIdx = content.indexOf('async function migrateFromUserData');
  var migrateSection = content.substring(migrateIdx, migrateIdx + 3000);

  // 验证：allSuccess 标记，失败时设为 false
  assert.ok(migrateSection.indexOf('allSuccess = false') > -1,
    '迁移失败时应标记 allSuccess = false');
  // 验证：仅当 allSuccess 时才删除 user_data
  assert.ok(migrateSection.indexOf('if (allSuccess') > -1,
    '仅当全部成功时才删除 user_data 数据（下次重试）');
});

test('migrateFromUserData 幂等性：迁移后不再触发', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var migrateIdx = content.indexOf('async function migrateFromUserData');
  var migrateSection = content.substring(migrateIdx, migrateIdx + 3000);

  // 验证：user_data 无 inspirations 时直接返回空数组
  assert.ok(migrateSection.indexOf('allInspirations.length === 0') > -1,
    'user_data 无 inspirations 时直接返回（幂等，不重复触发）');
});

test('认领功能不受方案M影响：listOrphans 保持不变', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var orphanIdx = content.indexOf('async function listOrphans');
  assert.ok(orphanIdx > -1, 'listOrphans 函数仍存在');
  var orphanSection = content.substring(orphanIdx, orphanIdx + 600);
  // 验证 listOrphans 仍查无 _openid 的孤儿记录
  assert.ok(orphanSection.indexOf("_.or([{ _openid: _.exists(false) }, { _openid: '' }, { _openid: null }])") > -1,
    'listOrphans 仍查无 _openid 的孤儿记录');
});

test('认领功能不受方案M影响：claimOne/claimBatch 保持不变', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  // claimOne 仍存在且逻辑不变
  var claimOneIdx = content.indexOf('async function claimOne');
  assert.ok(claimOneIdx > -1, 'claimOne 函数仍存在');
  var claimOneSection = content.substring(claimOneIdx, claimOneIdx + 1000);
  assert.ok(claimOneSection.indexOf('该记录已被认领') > -1,
    'claimOne 仍校验"已被认领"');
  assert.ok(claimOneSection.indexOf('_openid: openid') > -1,
    'claimOne 仍写 _openid');

  // claimBatch 仍存在
  var claimBatchIdx = content.indexOf('async function claimBatch');
  assert.ok(claimBatchIdx > -1, 'claimBatch 函数仍存在');
});

test('认领功能不受方案M影响：unclaimNonLocal/claimMine 保持不变', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  assert.ok(content.indexOf('async function unclaimNonLocal') > -1,
    'unclaimNonLocal 函数仍存在');
  assert.ok(content.indexOf('async function claimMine') > -1,
    'claimMine 函数仍存在');
  // list 中的 localIds 精准认领逻辑保持不变
  var listIdx = content.indexOf('async function listInspirations');
  var listSection = content.substring(listIdx, listIdx + 1500);
  assert.ok(listSection.indexOf('localIds[i]') > -1,
    'list 仍通过 localIds 精准认领');
});

test('方案M 迁移的记录带 _openid（不会产生新孤儿）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var migrateIdx = content.indexOf('async function migrateFromUserData');
  var migrateSection = content.substring(migrateIdx, migrateIdx + 3000);
  // 迁移 add 时写 _openid
  var addIdx = migrateSection.indexOf("db.collection('inspirations').add");
  var addSection = migrateSection.substring(addIdx, addIdx + 400);
  assert.ok(addSection.indexOf('_openid: openid') > -1,
    '迁移 add 时必须写 _openid（避免产生新孤儿）');
});

// ==================== 测试组8: 四模块 migrateFromUserData 全覆盖验证 ====================
console.log('\n📦 测试组8: 四模块 migrateFromUserData 全覆盖验证（防数据丢失）');

test('inspiration 云函数有 migrateFromUserData（迁移历史数据）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  assert.ok(content.indexOf('async function migrateFromUserData') > -1,
    'inspiration 云函数必须有 migrateFromUserData');
  assert.ok(content.indexOf("db.collection('user_data')") > -1,
    'inspiration migrateFromUserData 必须查 user_data');
  assert.ok(content.indexOf("db.collection('inspirations').add") > -1,
    'inspiration migrateFromUserData 必须写入 inspirations 集合');
});

test('worker 云函数有 migrateFromUserData（迁移历史数据）', function () {
  var content = fs.readFileSync('./cloudfunctions/worker/index.js', 'utf8');
  assert.ok(content.indexOf('async function migrateFromUserData') > -1,
    'worker 云函数必须有 migrateFromUserData');
  assert.ok(content.indexOf("db.collection('user_data')") > -1,
    'worker migrateFromUserData 必须查 user_data');
  assert.ok(content.indexOf("db.collection('workers').add") > -1,
    'worker migrateFromUserData 必须写入 workers 集合');
});

test('bookkeeping 云函数有 migrateFromUserData（迁移历史数据）', function () {
  var content = fs.readFileSync('./cloudfunctions/bookkeeping/index.js', 'utf8');
  assert.ok(content.indexOf('async function migrateFromUserData') > -1,
    'bookkeeping 云函数必须有 migrateFromUserData');
  assert.ok(content.indexOf("db.collection('user_data')") > -1,
    'bookkeeping migrateFromUserData 必须查 user_data');
  assert.ok(content.indexOf("db.collection('bookkeeping').add") > -1,
    'bookkeeping migrateFromUserData 必须写入 bookkeeping 集合');
  // bookkeeping 用 openid（无下划线），但查 user_data 用 _openid
  var migrateIdx = content.indexOf('async function migrateFromUserData');
  var migrateSection = content.substring(migrateIdx, migrateIdx + 2000);
  assert.ok(migrateSection.indexOf("_openid: openid") > -1,
    'bookkeeping migrateFromUserData 查 user_data 必须用 _openid');
  assert.ok(migrateSection.indexOf("openid: openid") > -1,
    'bookkeeping migrateFromUserData 写 bookkeeping 集合必须用 openid');
});

test('checklist 云函数有 migrateFromUserData（迁移历史数据）', function () {
  var content = fs.readFileSync('./cloudfunctions/checklist/index.js', 'utf8');
  assert.ok(content.indexOf('async function migrateFromUserData') > -1,
    'checklist 云函数必须有 migrateFromUserData');
  assert.ok(content.indexOf("db.collection('user_data')") > -1,
    'checklist migrateFromUserData 必须查 user_data');
  // checklist 迁移 4 个字段到 4 个集合
  assert.ok(content.indexOf("db.collection('checklist_results').add") > -1 ||
             content.indexOf("ensureCollection('checklist_results')") > -1,
    'checklist migrateFromUserData 必须迁移 checklistResults');
});

test('四个云函数的 listAll/list 都触发 migrateFromUserData', function () {
  // inspiration: list 末尾调用
  var inspContent = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  assert.ok(inspContent.indexOf('migrateFromUserData(openid') > -1,
    'inspiration list 必须调用 migrateFromUserData');
  // worker: list 末尾调用
  var workerContent = fs.readFileSync('./cloudfunctions/worker/index.js', 'utf8');
  assert.ok(workerContent.indexOf('migrateFromUserData(openid') > -1,
    'worker list 必须调用 migrateFromUserData');
  // bookkeeping: listAll/list 调用
  var bkContent = fs.readFileSync('./cloudfunctions/bookkeeping/index.js', 'utf8');
  assert.ok(bkContent.indexOf('migrateFromUserData(openid') > -1,
    'bookkeeping listAll/list 必须调用 migrateFromUserData');
  // checklist: 4 个 listAll 调用
  var clContent = fs.readFileSync('./cloudfunctions/checklist/index.js', 'utf8');
  var clMigrateCount = (clContent.match(/migrateFromUserData\(openid\)/g) || []).length;
  assert.ok(clMigrateCount >= 5,
    'checklist 4 个 listAll + 1 个函数定义必须调用 migrateFromUserData，实际 ' + clMigrateCount);
});

test('sync 云函数 方案N 包含三个新集合（progress_data/budget_data/misc_data）', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  // 方案N：user_data 已拆分为 3 个独立集合，原 fieldsToStrip 裁剪逻辑已移除
  assert.strictEqual(content.indexOf('fieldsToStrip'), -1,
    '方案N 已移除 fieldsToStrip 裁剪逻辑');
  // 验证 3 个新集合均被 sync 云函数操作
  var collections = ['progress_data', 'budget_data', 'misc_data'];
  for (var i = 0; i < collections.length; i++) {
    assert.ok(content.indexOf('db.collection("' + collections[i] + '")') > -1,
      'sync 云函数必须操作 ' + collections[i] + ' 集合');
  }
});

test('app.js collectAllLocalData 不再收集 8 个字段', function () {
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  var collectIdx = content.indexOf('collectAllLocalData');
  var collectSection = content.substring(collectIdx, collectIdx + 3000);
  // 这些字段的收集逻辑应该已被移除
  var removedFields = ['td.workers', 'td.bookkeepingRecords', 'td.checkResults',
                       'td.checklistResults', 'td.checklistCustom', 'td.latestReport'];
  for (var i = 0; i < removedFields.length; i++) {
    assert.strictEqual(collectSection.indexOf(removedFields[i]), -1,
      'collectAllLocalData 不应再收集 ' + removedFields[i]);
  }
});

// ==================== 测试组Q: 灵感图多端同步修复（unclaimNonLocal 误清问题） ====================
console.log('\n📦 测试组Q: 灵感图多端同步修复（unclaimNonLocal 误清 _openid）');

test('Q.1 inspiration/index.js 不再调用 unclaimNonLocal（避免误清多端新增记录）', function () {
  var content = fs.readFileSync('./miniprogram/pages/inspiration/index.js', 'utf8');
  var idx = content.indexOf('loadCloudInspirations');
  if (idx === -1) idx = 0;
  var section = content.substring(idx, idx + 3000);
  assert.strictEqual(section.indexOf('unclaimNonLocal'), -1,
    '前端不应再调用 unclaimNonLocal（会误清多端新增记录的 _openid）');
});

test('Q.2 inspiration 云函数 listInspirations 包含自动认领近期孤儿逻辑（修复已被误清的记录）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  var idx = content.indexOf('async function listInspirations');
  var nextFn = content.indexOf('async function migrateFromUserData', idx);
  var section = content.substring(idx, nextFn);
  // 应有自动认领近期孤儿的逻辑
  assert.ok(section.indexOf('oneDayAgo') > -1 || section.indexOf('24 * 60 * 60 * 1000') > -1,
    'listInspirations 应有 24 小时内近期孤儿判断逻辑');
  assert.ok(section.indexOf('orphanRes') > -1 || section.indexOf('orphan') > -1,
    'listInspirations 应有查询孤儿记录的逻辑');
  assert.ok(section.indexOf('claimedOrphans') > -1,
    'listInspirations 应有自动认领孤儿的逻辑');
});

test('Q.3 inspiration 云函数 unclaimNonLocal 仍保留（向后兼容，但前端不再调用）', function () {
  var content = fs.readFileSync('./cloudfunctions/inspiration/index.js', 'utf8');
  assert.ok(content.indexOf('async function unclaimNonLocal') > -1,
    'unclaimNonLocal 云函数应保留（向后兼容），但前端不再调用');
});

// ==================== 测试组R: 图片上传 http 误判修复 ====================
console.log('\n📦 测试组R: 图片上传 http 误判修复（防止本地临时路径跳过上传）');

test('R.1 inspiration/add.js uploadImages 不再凭 http 前缀跳过上传', function () {
  var content = fs.readFileSync('./miniprogram/pages/inspiration/add.js', 'utf8');
  // 不应再有 'http' 前缀判断跳过上传（会误判微信开发者工具的 http://tmp/ 本地临时路径）
  var uploadBlock = content.substring(content.indexOf('uploadImages'), content.indexOf('return Promise.all(uploadPromises);'));
  assert.ok(uploadBlock.indexOf("indexOf('http')") === -1 && uploadBlock.indexOf('indexOf("http")') === -1,
    'uploadImages 不应再用 http 前缀判断跳过上传（http://tmp/ 是本地临时路径，需上传）');
  // 应只凭 cloud:// 前缀跳过上传
  assert.ok(uploadBlock.indexOf("indexOf('cloud://')") > -1,
    'uploadImages 应只凭 cloud:// 前缀判断已上传');
});

test('R.2 worker/add.js uploadImages 不再凭 http 前缀跳过上传', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/add.js', 'utf8');
  var uploadBlock = content.substring(content.indexOf('uploadImages'), content.indexOf('return Promise.all(uploadPromises);'));
  assert.ok(uploadBlock.indexOf("indexOf('http')") === -1 && uploadBlock.indexOf('indexOf("http")') === -1,
    'worker uploadImages 不应再用 http 前缀判断跳过上传');
  assert.ok(uploadBlock.indexOf("indexOf('cloud://')") > -1,
    'worker uploadImages 应只凭 cloud:// 前缀判断已上传');
});

test('R.3 mine/index.js 头像上传不再凭 http 前缀跳过上传', function () {
  var content = fs.readFileSync('./miniprogram/pages/mine/index.js', 'utf8');
  // 头像上传判断块不应再用 http 前缀跳过
  var avatarBlock = content.substring(content.indexOf('第一步：上传新头像'), content.indexOf('avatarPromise.then'));
  assert.ok(avatarBlock.indexOf('indexOf("http")') === -1 && avatarBlock.indexOf("indexOf('http')") === -1,
    '头像上传不应再用 http 前缀判断跳过上传');
  assert.ok(avatarBlock.indexOf('indexOf("cloud://")') > -1 || avatarBlock.indexOf("indexOf('cloud://')") > -1,
    '头像上传应只凭 cloud:// 前缀判断已上传');
});

test('R.4 inspiration/add.js uploadImages 校验上传返回的 fileID 是 cloud:// 开头', function () {
  var content = fs.readFileSync('./miniprogram/pages/inspiration/add.js', 'utf8');
  assert.ok(content.indexOf("res.fileID.indexOf('cloud://') === 0") > -1,
    'uploadImages 应校验返回的 fileID 是 cloud:// 开头，避免静默失败');
});

test('R.5 模拟：http://tmp/ 路径不应被判为已上传（回归测试）', function () {
  // 复刻修复后的判断逻辑
  function shouldSkipUpload(filePath) {
    return filePath.indexOf('cloud://') === 0;
  }
  // 微信开发者工具的本地临时路径，必须上传
  assert.strictEqual(shouldSkipUpload('http://tmp/wxabcd123.jpg'), false,
    'http://tmp/ 是本地临时路径，不应跳过上传');
  // 真机本地临时路径，必须上传
  assert.strictEqual(shouldSkipUpload('wxfile://tmp_abcd123.jpg'), false,
    'wxfile:// 是本地临时路径，不应跳过上传');
  // 已上传到云存储的 fileID，应跳过
  assert.strictEqual(shouldSkipUpload('cloud://env-id.xxxx/inspirations/123.jpg'), true,
    'cloud:// 是已上传的 fileID，应跳过上传');
});

test('R.6 旧 bug 复现：凭 http 前缀跳过会导致 http://tmp/ 被误判', function () {
  // 复刻旧的有 bug 的判断逻辑
  function buggyShouldSkipUpload(filePath) {
    return filePath.indexOf('cloud://') === 0 || filePath.indexOf('http') === 0;
  }
  // 旧逻辑会误判 http://tmp/ 为已上传，导致跳过上传 → 另一端图片不显示
  assert.strictEqual(buggyShouldSkipUpload('http://tmp/wxabcd123.jpg'), true,
    '旧 bug：http://tmp/ 被误判为已上传，跳过上传（这是问题根因）');
});

// ==================== 测试组S: 工人多端同步修复（unclaimNonLocal 误清 _openid） ====================
console.log('\n📦 测试组S: 工人多端同步修复（与灵感图同构修复）');

test('S.1 worker/index.js 不再调用 unclaimNonLocal（避免误清多端新增记录）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // loadWorkers 函数体
  var start = content.indexOf('loadWorkers: function');
  var end = content.indexOf('loadLocalWorkers: function');
  var section = content.substring(start, end);
  // 检查不再有 action: 'unclaimNonLocal' 的实际调用（注释中提及不算）
  assert.strictEqual(section.indexOf("action: 'unclaimNonLocal'"), -1,
    'worker 页面 loadWorkers 不应再调用 unclaimNonLocal（会误清多端新增记录的 _openid）');
  assert.strictEqual(section.indexOf('action: "unclaimNonLocal"'), -1,
    'worker 页面 loadWorkers 不应再调用 unclaimNonLocal（会误清多端新增记录的 _openid）');
});

test('S.2 worker 云函数 listWorkers 包含自动认领近期孤儿逻辑（修复已被误清的记录）', function () {
  var content = fs.readFileSync('./cloudfunctions/worker/index.js', 'utf8');
  var start = content.indexOf('async function listWorkers');
  var end = content.indexOf('async function migrateFromUserData');
  var section = content.substring(start, end);
  assert.ok(section.indexOf('oneDayAgo') > -1,
    'listWorkers 应有 24 小时近期孤儿判断');
  assert.ok(section.indexOf('自动认领近期孤儿') > -1 || section.indexOf('claimedOrphans') > -1,
    'listWorkers 应有自动认领近期孤儿的逻辑');
});

test('S.3 worker 云函数 unclaimNonLocal 仍保留（向后兼容，但前端不再调用）', function () {
  var content = fs.readFileSync('./cloudfunctions/worker/index.js', 'utf8');
  assert.ok(content.indexOf('async function unclaimNonLocal') > -1,
    'unclaimNonLocal 云函数应保留（向后兼容），但前端不再调用');
});

// ==================== 总结 ====================
console.log('\n=========================================');
console.log('📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
console.log('=========================================');

if (failed > 0) {
  process.exit(1);
}
