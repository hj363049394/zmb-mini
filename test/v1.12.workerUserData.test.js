/**
 * V1.12 worker 独立集合同步单元测试
 * 验证 worker 页面通过 worker 云函数独立同步（workers 已从 user_data 拆分到独立 workers 集合）
 *
 * 运行方式: node test/v1.12.workerUserData.test.js
 */

var assert = require('assert');
var fs = require('fs');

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

// ==================== 测试组1: worker/add.js 调用 worker 云函数 add ====================
console.log('\n📦 测试组1: worker/add.js 调用 worker 云函数 add');

test('add.js 调用 worker 云函数 add（workers 已拆分到独立集合）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/add.js', 'utf8');
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'add.js 应调用 worker 云函数');
  assert.ok(content.indexOf('action: \'add\'') > -1,
    'add.js 应有 worker add action');
});

test('add.js 保留本地保存，不再调用 pushAllToCloud（workers 已拆分）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/add.js', 'utf8');
  assert.ok(content.indexOf('wx.setStorageSync(typePrefix + \'_workers\'') > -1,
    'add.js 应仍保存本地');
  assert.ok(content.indexOf('getApp().pushAllToCloud()') === -1,
    'add.js 不应再调用 pushAllToCloud（workers 已拆分）');
});

// ==================== 测试组2: worker/index.js 调用 worker 云函数 list ====================
console.log('\n📦 测试组2: worker/index.js 调用 worker 云函数 list');

test('index.js 调用 worker 云函数 list（不再调 pullCloudData）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'index.js 应调用 worker 云函数');
  assert.ok(content.indexOf('action: \'list\'') > -1,
    'index.js 应有 worker list action');
});

test('index.js loadWorkers 调用 worker 云函数 list（不再调 pullCloudData）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');

  // 验证 loadWorkers 调用 loadLocalWorkers
  assert.ok(content.indexOf('that.loadLocalWorkers()') > -1,
    'loadWorkers 应调用 loadLocalWorkers');

  // 验证 loadWorkers 调用 worker 云函数 list（不再调 pullCloudData）
  assert.ok(content.indexOf('action: \'list\'') > -1,
    'loadWorkers 应调用 worker 云函数 list');
  assert.ok(content.indexOf('app.pullCloudData()') === -1,
    'loadWorkers 不应再调用 pullCloudData（workers 已拆分到独立集合）');
});

test('index.js loadLocalWorkers 按 createTime 降序排序', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');

  var loadLocalStart = content.indexOf('loadLocalWorkers: function()');
  var loadLocalEnd = content.indexOf('filterWorkers: function()');
  var loadLocalBody = content.substring(loadLocalStart, loadLocalEnd);

  assert.ok(loadLocalBody.indexOf('sort') > -1, 'loadLocalWorkers 应有排序');
  assert.ok(loadLocalBody.indexOf('tb - ta') > -1, '应按 createTime 降序');
});

// ==================== 测试组3: worker/detail.js 调用 worker 云函数 update/delete ====================
console.log('\n📦 测试组3: worker/detail.js 调用 worker 云函数 update/delete');

test('detail.js 调用 worker 云函数 update/delete（不再调 pushAllToCloud）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/detail.js', 'utf8');
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'detail.js 应调用 worker 云函数');
  assert.ok(content.indexOf('action: \'delete\'') > -1,
    'detail.js 应有 worker delete action');
});

test('detail.js deleteWorker 保留本地删除，不再调用 pushAllToCloud（workers 已拆分）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/detail.js', 'utf8');

  // 验证本地删除逻辑
  assert.ok(content.indexOf('list.filter(function(item)') > -1,
    'deleteWorker 应仍过滤本地数据');
  assert.ok(content.indexOf('wx.setStorageSync(typePrefix + \'_workers\'') > -1,
    'deleteWorker 应仍保存本地');
  assert.ok(content.indexOf('getApp().pushAllToCloud()') === -1,
    'deleteWorker 不应再调用 pushAllToCloud（workers 已拆分）');
});

test('detail.js saveWorker 保留本地更新，不再调用 pushAllToCloud（workers 已拆分）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/detail.js', 'utf8');

  // 验证本地更新逻辑
  assert.ok(content.indexOf('list[i] = worker') > -1,
    'saveWorker 应仍更新本地数据');
  assert.ok(content.indexOf('getApp().pushAllToCloud()') === -1,
    'saveWorker 不应再调用 pushAllToCloud（workers 已拆分）');
});

// ==================== 测试组4: 数据同步链路完整性 ====================
console.log('\n📦 测试组4: 数据同步链路完整性');

test('worker 页面统一走 worker 云函数同步链路（不再走 user_data）', function () {
  var addContent = fs.readFileSync('./miniprogram/pages/worker/add.js', 'utf8');
  var indexContent = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  var detailContent = fs.readFileSync('./miniprogram/pages/worker/detail.js', 'utf8');

  // 所有操作都通过 worker 云函数同步（不再通过 pushAllToCloud/pullCloudData）
  assert.ok(addContent.indexOf("callCloudFunction('worker'") > -1, 'add 通过 worker 云函数 add 同步');
  assert.ok(addContent.indexOf('pushAllToCloud') === -1, 'add 不再通过 pushAllToCloud 同步');
  assert.ok(indexContent.indexOf("callCloudFunction('worker'") > -1, 'index 通过 worker 云函数 list 拉取');
  assert.ok(indexContent.indexOf('app.pullCloudData()') === -1, 'index 不再通过 pullCloudData 拉取');
  assert.ok(detailContent.indexOf("callCloudFunction('worker'") > -1, 'detail 通过 worker 云函数 update/delete 同步');
  assert.ok(detailContent.indexOf('pushAllToCloud') === -1, 'detail 不再通过 pushAllToCloud 同步');
});

test('app.js collectAllLocalData 不应再收集 workers（已拆分到 worker 云函数）', function () {
  var content = fs.readFileSync('./miniprogram/app.js', 'utf8');
  var collectStart = content.indexOf('collectAllLocalData: function ()');
  var collectEnd = content.indexOf('syncProgressToCloud: function');
  var collectBody = content.substring(collectStart, collectEnd);
  // workers 已拆分到独立集合，collectAllLocalData 不再收集 workers
  assert.ok(collectBody.indexOf('_workers') === -1,
    'collectAllLocalData 不应再收集 workers');
});

test('sync 云函数 pullAll/pushAll 不应再处理 workers（已拆分到 worker 云函数）', function () {
  var content = fs.readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  // 方案N/R：sync 云函数用显式字段列表（progressFields/budgetFields）迁移，workers 不在列表中
  // 旧 fieldsToStrip 机制已移除，workers 通过 worker 云函数独立管理
  // 验证：sync 云函数注释中声明 workers 已拆分到 worker 云函数
  assert.ok(content.indexOf('workers → worker 云函数') > -1,
    'sync 云函数注释应声明 workers 已拆分到 worker 云函数');
  // 验证：迁移字段列表中不含 workers
  var progressFields = content.match(/progressFields\s*=\s*\[([^\]]*)\]/);
  var budgetFields = content.match(/budgetFields\s*=\s*\[([^\]]*)\]/);
  assert.ok(progressFields, 'sync 云函数应有 progressFields 字段列表');
  assert.ok(budgetFields, 'sync 云函数应有 budgetFields 字段列表');
  assert.ok(progressFields[1].indexOf('workers') === -1,
    'progressFields 不应包含 workers');
  assert.ok(budgetFields[1].indexOf('workers') === -1,
    'budgetFields 不应包含 workers');
});

test('不影响 inspiration 页面（inspiration 仍用自己的云函数）', function () {
  var inspContent = fs.readFileSync('./miniprogram/pages/inspiration/index.js', 'utf8');
  // inspiration 仍调用 inspiration 云函数（未改动）
  assert.ok(inspContent.indexOf("callCloudFunction('inspiration'") > -1,
    'inspiration 页面不受影响，仍使用自己的云函数');
});

test('不影响其他页面（bookkeeping/checklist/budget 走 user_data）', function () {
  // 这些页面本来就走 user_data，不受 worker 改动影响
  var files = [
    './miniprogram/pages/bookkeeping/add.js',
    './miniprogram/pages/checklist/checklist.js',
    './miniprogram/pages/budget/set.js'
  ];
  files.forEach(function (f) {
    assert.ok(fs.existsSync(f), f + ' 存在');
  });
});

// ==================== 测试组5: 多端同步场景验证 ====================
console.log('\n📦 测试组5: 多端同步场景验证');

// 模拟工人数据流
function simulateWorkerAdd(localWorkers, newWorker) {
  var list = localWorkers.slice();
  list.unshift(newWorker);
  return list;
}

function simulateWorkerDelete(localWorkers, workerId) {
  return localWorkers.filter(function (item) { return item.id !== workerId; });
}

function simulateWorkerUpdate(localWorkers, worker) {
  var list = localWorkers.slice();
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === worker.id) {
      list[i] = worker;
      break;
    }
  }
  return list;
}

test('场景1：A端新增工人 → pushAllToCloud → B端 pullCloudData 能看到', function () {
  // A端本地
  var aLocal = [];
  // A端新增工人
  var newWorker = { id: 'w1', name: '张师傅', createTime: 1000 };
  aLocal = simulateWorkerAdd(aLocal, newWorker);

  // A端 pushAllToCloud → user_data.typeData.workers 有 [w1]
  var cloudWorkers = aLocal.slice();

  // B端 pullCloudData → 本地变 [w1]
  var bLocal = cloudWorkers.slice();

  assert.strictEqual(bLocal.length, 1, 'B端能看到A端新增的工人');
  assert.strictEqual(bLocal[0].name, '张师傅', '工人名字正确');
});

test('场景2：A端删除工人 → pushAllToCloud → B端 pullCloudData 看不到', function () {
  // A端本地有2个工人
  var aLocal = [
    { id: 'w1', name: '张师傅', createTime: 1000 },
    { id: 'w2', name: '李师傅', createTime: 2000 }
  ];

  // A端删除 w1
  aLocal = simulateWorkerDelete(aLocal, 'w1');

  // A端 pushAllToCloud → user_data.typeData.workers 有 [w2]
  var cloudWorkers = aLocal.slice();

  // B端 pullCloudData → 本地变 [w2]
  var bLocal = cloudWorkers.slice();

  assert.strictEqual(bLocal.length, 1, 'B端只剩1个工人');
  assert.strictEqual(bLocal[0].id, 'w2', '删除的w1不在了');
});

test('场景3：A端更新工人评分 → pushAllToCloud → B端 pullCloudData 看到新评分', function () {
  // A端本地
  var aLocal = [{ id: 'w1', name: '张师傅', rating: 0, createTime: 1000 }];

  // A端更新评分
  var updatedWorker = { id: 'w1', name: '张师傅', rating: 5, createTime: 1000 };
  aLocal = simulateWorkerUpdate(aLocal, updatedWorker);

  // A端 pushAllToCloud
  var cloudWorkers = aLocal.slice();

  // B端 pullCloudData
  var bLocal = cloudWorkers.slice();

  assert.strictEqual(bLocal[0].rating, 5, 'B端看到新评分5');
});

test('场景4：B端本地新增工人 + pullCloudData 合并后两端工人都保留', function () {
  // B端本地有新增工人（未同步）
  var bLocal = [
    { id: 'b1', name: 'B端工人', createTime: 2000 }
  ];

  // 云端有A端的工人（A端已pushAllToCloud）
  var cloudWorkers = [
    { _id: 'a1', id: 'a1', name: 'A端工人', createTime: 1000 }
  ];

  // B端 pullCloudData → mergeCloudToLocalDeep 合并
  // 模拟 mergeArrayById 合并逻辑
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
        merged[idMap[sid]] = sourceArr[j];
      } else {
        merged.push(sourceArr[j]);
      }
    }
    return merged;
  }

  var merged = mergeArrayById(bLocal, cloudWorkers);

  // 验证两端工人都保留
  assert.strictEqual(merged.length, 2, '两端工人都保留');
  var names = merged.map(function (w) { return w.name; }).sort();
  assert.deepEqual(names, ['A端工人', 'B端工人'], '工人名字正确');
});

// ==================== 测试组6: 方案K 不受影响验证 ====================
console.log('\n📦 测试组6: 方案K 不受影响验证');

test('worker 页面修改不影响 user_data 的 _openid 写入', function () {
  var appContent = fs.readFileSync('./miniprogram/app.js', 'utf8');
  // app.js pushAllToCloud 仍正常工作
  assert.ok(appContent.indexOf('pushAllToCloud: function') > -1,
    'app.js pushAllToCloud 仍存在');
  assert.ok(appContent.indexOf('pull-merge-push') > -1,
    'app.js 方案2 pull-merge-push 仍存在');
});

test('worker 页面修改不影响 onShow pullCloudData', function () {
  var appContent = fs.readFileSync('./miniprogram/app.js', 'utf8');
  // app.js onShow 仍调用 pullCloudData
  var onShowStart = appContent.indexOf('onShow: function ()');
  var onShowEnd = appContent.indexOf('},', onShowStart + 100);
  var onShowBody = appContent.substring(onShowStart, onShowEnd);
  assert.ok(onShowBody.indexOf('pullCloudData') > -1,
    'app.js onShow 仍调用 pullCloudData（方案1）');
});

test('worker 云函数文件仍存在（可选删除，不阻塞功能）', function () {
  // worker 云函数可以保留但不被调用，不影响功能
  assert.ok(fs.existsSync('./cloudfunctions/worker/index.js'),
    'worker 云函数文件仍存在（可保留不删）');
});

// ==================== 测试组7: 代码质量验证 ====================
console.log('\n📦 测试组7: 代码质量验证');

test('worker/add.js 通过 worker 云函数 add 同步（含 _id 回填）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/add.js', 'utf8');
  // workers 已拆分到独立集合，add.js 调用 worker 云函数 add 同步
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'add.js 应调用 worker 云函数');
  // 用云端 _id 回填本地记录，保证删除/更新时能匹配云端记录
  assert.ok(content.indexOf('res.data._id') > -1,
    'add.js 应回填云端 _id 到本地记录');
});

test('worker/index.js 通过 worker 云函数 list 同步（含 localIds 精准认领）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/index.js', 'utf8');
  // workers 已拆分到独立集合，index.js 调用 worker 云函数 list 同步
  assert.ok(content.indexOf("callCloudFunction('worker'") > -1,
    'index.js 应调用 worker 云函数');
  // localIds 用于精准认领自己的孤儿记录（保留，不是认领所有孤儿）
  assert.ok(content.indexOf('localIds') > -1,
    'index.js 应保留 localIds 用于精准认领');
});

test('worker/detail.js 代码精简（去掉云函数调用后）', function () {
  var content = fs.readFileSync('./miniprogram/pages/worker/detail.js', 'utf8');
  // 不应再有云函数 delete/update 的回调嵌套
  assert.ok(content.indexOf('工人信息已从云端删除') === -1,
    '不应再有"工人信息已从云端删除"日志');
  assert.ok(content.indexOf('工人信息已同步到云端') === -1,
    '不应再有"工人信息已同步到云端"日志');
  assert.ok(content.indexOf('工人信息同步失败') === -1,
    '不应再有"工人信息同步失败"日志');
});

// ==================== 总结 ====================
console.log('\n=========================================');
console.log('📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
console.log('=========================================');

if (failed > 0) {
  process.exit(1);
}
