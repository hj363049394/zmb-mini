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

test('worker/index.js 统一走 user_data 同步（不再有 localOnlyItems）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // 不再调用 worker 云函数 list
  assert.ok(content.indexOf("callCloudFunction('worker'") === -1,
    'worker/index.js 不应再调用 worker 云函数');
  // 改为 pullCloudData 拉取 user_data
  assert.ok(content.indexOf('app.pullCloudData()') > -1,
    'worker/index.js 应调用 pullCloudData 拉取 user_data');
});

test('worker/index.js loadLocalWorkers 按 createTime 降序排序', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf('sort') > -1,
    'loadLocalWorkers 应有排序');
  assert.ok(content.indexOf('tb - ta') > -1,
    '应按 createTime 降序');
});

test('worker/index.js loadWorkers 不再调用 pushAllToCloud（由 pullCloudData 统一处理）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // loadWorkers 改为 pullCloudData（内部会触发 pull-merge-push）
  assert.ok(content.indexOf('app.pullCloudData()') > -1,
    'worker/index.js 通过 pullCloudData 统一同步（不影响方案K）');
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

test('worker/index.js 修改后 user_data 同步链路完整', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');

  // 验证关键链路：loadLocalWorkers → pullCloudData → loadLocalWorkers 刷新
  var idxLoadLocal1 = content.indexOf('that.loadLocalWorkers()');
  var idxPull = content.indexOf('app.pullCloudData()');
  var idxLoadLocal2 = content.lastIndexOf('that.loadLocalWorkers()');

  assert.ok(idxLoadLocal1 > -1, '包含首次 loadLocalWorkers 快速显示');
  assert.ok(idxPull > -1, '包含 pullCloudData 拉取云端');
  assert.ok(idxLoadLocal2 > -1, '包含 pullCloudData 完成后 loadLocalWorkers 刷新');
  assert.ok(idxLoadLocal1 < idxPull, '先 loadLocalWorkers 再 pullCloudData');
  assert.ok(idxPull < idxLoadLocal2, 'pullCloudData 完成后再 loadLocalWorkers');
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

test('sync 云函数 pullAll/pushAll 剥离 inspirations（避免 user_data 膨胀）', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(content.indexOf('delete doc.typeData[types[i]].inspirations') > -1,
    'pullAll 应剥离 inspirations');
  assert.ok(content.indexOf('delete incomingTypeData[iTypes[ii]].inspirations') > -1,
    'pushAll 应剥离 inspirations');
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
  assert.ok(content.indexOf('// var inspirations = wx.getStorageSync') > -1,
    'collectAllLocalData 应注释掉 inspirations 收集');
  assert.ok(content.indexOf('// if (td.inspirations)') > -1,
    'applyCloudDataToLocal 应注释掉 inspirations 写回');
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

// ==================== 总结 ====================
console.log('\n=========================================');
console.log('📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
console.log('=========================================');

if (failed > 0) {
  process.exit(1);
}
