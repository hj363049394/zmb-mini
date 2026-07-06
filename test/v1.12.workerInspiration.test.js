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

test('worker/index.js 包含本地独有项合并逻辑', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf('localOnlyItems') > -1,
    'worker/index.js 应有 localOnlyItems 变量');
  assert.ok(content.indexOf('if (!localItem._id) return true') > -1,
    'worker/index.js 应保留无_id的本地新增项');
  assert.ok(content.indexOf('mergedList = list.concat(localOnlyItems)') > -1,
    'worker/index.js 应合并本地独有项');
});

test('worker/index.js 保留 createTime 降序排序', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf('mergedList.sort') > -1,
    'worker/index.js 应对合并结果排序');
  assert.ok(content.indexOf('tb - ta') > -1,
    'worker/index.js 应按 createTime 降序');
});

test('worker/index.js 仍调用 pushAllToCloud（不影响方案K）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf('app.pushAllToCloud()') > -1,
    'worker/index.js 应仍调用 pushAllToCloud（不影响方案K同步链路）');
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

test('worker/index.js 修改后 pushAllToCloud 链路完整', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');

  // 验证关键链路：云端list → 合并 → setData → setStorageSync → pushAllToCloud
  var idxList = content.indexOf('res.data.map');
  var idxMerge = content.indexOf('localOnlyItems');
  var idxSetData = content.indexOf('that.setData({ workers: mergedList })');
  var idxStorage = content.indexOf("wx.setStorageSync(typePrefix + '_workers', JSON.stringify(mergedList))");
  var idxPush = content.indexOf('app.pushAllToCloud()');

  assert.ok(idxList > -1, '包含云端list处理');
  assert.ok(idxMerge > -1, '包含合并逻辑');
  assert.ok(idxSetData > -1, '包含setData更新UI');
  assert.ok(idxStorage > -1, '包含setStorageSync更新本地');
  assert.ok(idxPush > -1, '包含pushAllToCloud同步到云端');

  // 验证顺序
  assert.ok(idxList < idxMerge, 'list处理在合并之前');
  assert.ok(idxMerge < idxSetData, '合并在setData之前');
  assert.ok(idxSetData < idxStorage, 'setData在setStorageSync之前');
  assert.ok(idxStorage < idxPush, 'setStorageSync在pushAllToCloud之前');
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

// ==================== 总结 ====================
console.log('\n=========================================');
console.log('📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
console.log('=========================================');

if (failed > 0) {
  process.exit(1);
}
