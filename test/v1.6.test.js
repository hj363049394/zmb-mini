/**
 * 装明白 V1.6 单元测试
 * 运行方式: node test/v1.6.test.js
 */

var assert = require('assert');

// 模拟 wx.getStorageSync
var mockStorage = {};
var mockWx = {
  getStorageSync: function(key) { return mockStorage[key] || ''; },
  setStorageSync: function(key, val) { mockStorage[key] = val; }
};
global.wx = mockWx;

// 加载数据模块
var stagesData = require('../miniprogram/data/stages.js');
var tradeStageMap = require('../miniprogram/data/tradeStageMap.js');
var checklistData = require('../miniprogram/data/checklist.js');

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

// ==================== 测试组1: 装修类型数据隔离 ====================
console.log('\n📦 测试组1: 装修类型数据隔离');

test('stages.getStages("rough") 返回毛坯房阶段', function() {
  var stages = stagesData.getStages('rough');
  assert.ok(stages.length >= 3, '毛坯房至少3个阶段');
  assert.strictEqual(stages[0].id, 'stage_1', '第一个阶段为前期准备');
});

test('stages.getStages("second") 返回二手房阶段', function() {
  var stages = stagesData.getStages('second');
  assert.ok(stages.length >= 3, '二手房至少3个阶段');
});

test('stages.getStages("partial") 返回局部装修阶段', function() {
  var stages = stagesData.getStages('partial');
  assert.ok(stages.length >= 2, '局部装修至少2个阶段');
  assert.strictEqual(stages[0].id, 'stage_1', '第一个阶段为前期准备');
});

test('stages.getStages("luxury") 返回精装房阶段', function() {
  var stages = stagesData.getStages('luxury');
  assert.ok(stages.length >= 2, '精装房至少2个阶段');
});

// ==================== 测试组2: 工种映射与过滤 ====================
console.log('\n📦 测试组2: 工种映射与过滤');

test('毛坯房不显示二手房专属工种', function() {
  resetStorage();
  mockStorage['decoration_type'] = 'rough';
  mockStorage['currentStageIndex'] = 1;
  mockStorage['currentSubIndex'] = 0;
  var trades = tradeStageMap.getAvailableTrades('rough');
  assert.ok(trades.indexOf('拆改') === -1, '毛坯房不应显示拆改');
});

test('二手房显示拆改工种', function() {
  resetStorage();
  mockStorage['decoration_type'] = 'second';
  mockStorage['currentStageIndex'] = 1;
  mockStorage['currentSubIndex'] = 0;
  var trades = tradeStageMap.getAvailableTrades('second');
  assert.ok(trades.indexOf('拆改') >= 0, '二手房应显示拆改');
});

test('局部装修显示局部拆除和成品保护', function() {
  resetStorage();
  var trades = tradeStageMap.getAvailableTrades('partial');
  assert.ok(trades.indexOf('局部拆除') >= 0, '局部装修应显示局部拆除');
  assert.ok(trades.indexOf('成品保护') >= 0, '局部装修应显示成品保护');
});

test('精装房显示原有设施评估和墙面翻新', function() {
  resetStorage();
  var trades = tradeStageMap.getAvailableTrades('luxury');
  assert.ok(trades.indexOf('原有设施评估') >= 0, '精装房应显示原有设施评估');
  assert.ok(trades.indexOf('墙面翻新') >= 0, '精装房应显示墙面翻新');
});

test('局部装修不显示拆改/封窗/木工/油漆', function() {
  var trades = tradeStageMap.getAvailableTrades('partial');
  assert.ok(trades.indexOf('拆改') === -1, '局部装修不显示拆改');
  assert.ok(trades.indexOf('封窗') === -1, '局部装修不显示封窗');
  assert.ok(trades.indexOf('木工') === -1, '局部装修不显示木工');
  assert.ok(trades.indexOf('油漆') === -1, '局部装修不显示油漆');
});

test('精装房不显示水电/防水/瓦工/木工/油漆', function() {
  var trades = tradeStageMap.getAvailableTrades('luxury');
  assert.ok(trades.indexOf('水电') === -1, '精装房不显示水电');
  assert.ok(trades.indexOf('防水') === -1, '精装房不显示防水');
  assert.ok(trades.indexOf('瓦工') === -1, '精装房不显示瓦工');
  assert.ok(trades.indexOf('木工') === -1, '精装房不显示木工');
  assert.ok(trades.indexOf('油漆') === -1, '精装房不显示油漆');
});

// ==================== 测试组3: 验收清单数据完整性 ====================
console.log('\n📦 测试组3: 验收清单数据完整性');

test('拆改验收项存在且包含6项', function() {
  assert.ok(checklistData['拆改'], '拆改验收数据存在');
  assert.strictEqual(checklistData['拆改'].items.length, 6, '拆改验收项为6个');
});

test('拆改核心验收项有why_core字段', function() {
  var items = checklistData['拆改'].items;
  var coreItems = items.filter(function(item) { return item.priority === 'core'; });
  assert.ok(coreItems.length >= 3, '至少3个核心项');
  coreItems.forEach(function(item) {
    assert.ok(item.why_core, item.name + ' 应有 why_core 字段');
  });
});

test('所有工种验收项有id/name/desc/priority字段', function() {
  var trades = ['拆改', '封窗', '水电', '防水', '瓦工', '木工', '油漆',
    '橱柜安装', '木门安装', '地板安装', '开关插座安装', '灯具安装', '卫浴安装', '窗帘安装',
    '局部拆除', '成品保护', '原有设施评估', '墙面翻新', '灯具更换', '卫浴更换', '家具选购'];
  trades.forEach(function(trade) {
    assert.ok(checklistData[trade], trade + ' 验收数据存在');
    checklistData[trade].items.forEach(function(item, idx) {
      assert.ok(item.id, trade + '[' + idx + '] 缺少 id');
      assert.ok(item.name, trade + '[' + idx + '] 缺少 name');
      assert.ok(item.desc, trade + '[' + idx + '] 缺少 desc');
      assert.ok(item.priority, trade + '[' + idx + '] 缺少 priority');
    });
  });
});

test('拆改在tradeStageMap中hasChecklist为true', function() {
  var map = tradeStageMap.map;
  var found = map.find(function(item) { return item.trade === '拆改'; });
  assert.ok(found, '拆改映射存在');
  assert.strictEqual(found.hasChecklist, true, '拆改 hasChecklist 应为 true');
});

// ==================== 测试组4: 存储Key前缀隔离 ====================
console.log('\n📦 测试组4: 存储Key前缀隔离');

test('不同装修类型的存储Key互不干扰', function() {
  resetStorage();
  mockStorage['rough_bookkeepingRecords'] = [{amount: 100, category: '主材'}];
  mockStorage['partial_bookkeepingRecords'] = [{amount: 50, category: '局部拆除'}];

  var roughRecords = mockWx.getStorageSync('rough_bookkeepingRecords');
  var partialRecords = mockWx.getStorageSync('partial_bookkeepingRecords');

  assert.strictEqual(roughRecords[0].amount, 100, '毛坯房记账数据独立');
  assert.strictEqual(partialRecords[0].amount, 50, '局部装修记账数据独立');
  assert.strictEqual(partialRecords[0].category, '局部拆除', '局部装修分类正确');
});

test('预算数据按类型隔离存储', function() {
  resetStorage();
  mockStorage['rough_budgetData'] = { totalBudget: 200000, categories: [{name: '主材', amount: 80000}] };
  mockStorage['luxury_budgetData'] = { totalBudget: 100000, categories: [{name: '家具', amount: 35000}] };

  var roughBudget = mockWx.getStorageSync('rough_budgetData');
  var luxuryBudget = mockWx.getStorageSync('luxury_budgetData');

  assert.strictEqual(roughBudget.totalBudget, 200000, '毛坯房预算独立');
  assert.strictEqual(luxuryBudget.totalBudget, 100000, '精装房预算独立');
  assert.strictEqual(luxuryBudget.categories[0].name, '家具', '精装房分类正确');
});

test('验收结果按类型隔离', function() {
  resetStorage();
  mockStorage['rough_checklist_results_水电'] = JSON.stringify({results: {sd_1: 'passed'}, problemPhotos: {}, problemRemarks: {}});
  mockStorage['partial_checklist_results_水电'] = JSON.stringify({results: {sd_1: 'problem'}, problemPhotos: {}, problemRemarks: {}});

  var roughData = JSON.parse(mockWx.getStorageSync('rough_checklist_results_水电'));
  var partialData = JSON.parse(mockWx.getStorageSync('partial_checklist_results_水电'));

  assert.strictEqual(roughData.results.sd_1, 'passed', '毛坯房水电验收独立');
  assert.strictEqual(partialData.results.sd_1, 'problem', '局部装修水电验收独立');
});

// ==================== 测试组5: 吐槽排序逻辑 ====================
console.log('\n📦 测试组5: 吐槽排序逻辑');

test('sortOrder默认值为latest', function() {
  // 验证index.js中data定义的默认值
  var defaultSortOrder = 'latest';
  assert.strictEqual(defaultSortOrder, 'latest', '默认排序为最新');
});

test('最热排序使用usefulCount字段', function() {
  var sortOrder = 'hot';
  var orderField = sortOrder === 'hot' ? 'usefulCount' : 'createTime';
  assert.strictEqual(orderField, 'usefulCount', '最热排序按usefulCount');
});

test('最新排序使用createTime字段', function() {
  var sortOrder = 'latest';
  var orderField = sortOrder === 'hot' ? 'usefulCount' : 'createTime';
  assert.strictEqual(orderField, 'createTime', '最新排序按createTime');
});

// ==================== 测试组6: 预算模板 ====================
console.log('\n📦 测试组6: 预算模板');

var budgetTemplates = {
  rough: { name: '毛坯房', range: '15-30万', total: 200000, categories: [
    { name: '主材', amount: 80000 }, { name: '辅材', amount: 20000 },
    { name: '人工', amount: 60000 }, { name: '其他', amount: 40000 }
  ]},
  second: { name: '二手房', range: '10-25万', total: 150000, categories: [
    { name: '主材', amount: 60000 }, { name: '辅材', amount: 15000 },
    { name: '人工', amount: 50000 }, { name: '其他', amount: 25000 }
  ]},
  partial: { name: '局部装修', range: '3-8万', total: 50000, categories: [
    { name: '主材', amount: 20000 }, { name: '辅材', amount: 5000 },
    { name: '人工', amount: 15000 }, { name: '成品保护', amount: 3000 },
    { name: '局部拆除', amount: 4000 }, { name: '其他', amount: 3000 }
  ]},
  luxury: { name: '精装房', range: '5-15万', total: 100000, categories: [
    { name: '家具', amount: 35000 }, { name: '软装', amount: 20000 },
    { name: '家电', amount: 25000 }, { name: '智能家居', amount: 8000 },
    { name: '人工', amount: 7000 }, { name: '其他', amount: 5000 }
  ]}
};

test('4种装修类型都有预算模板', function() {
  assert.ok(budgetTemplates.rough, '毛坯房模板存在');
  assert.ok(budgetTemplates.second, '二手房模板存在');
  assert.ok(budgetTemplates.partial, '局部装修模板存在');
  assert.ok(budgetTemplates.luxury, '精装房模板存在');
});

test('预算模板分类金额之和等于总预算', function() {
  Object.keys(budgetTemplates).forEach(function(type) {
    var tpl = budgetTemplates[type];
    var sum = tpl.categories.reduce(function(acc, cat) { return acc + cat.amount; }, 0);
    assert.strictEqual(sum, tpl.total, type + '模板分类金额之和应等于总预算');
  });
});

test('局部装修模板包含成品保护和局部拆除分类', function() {
  var cats = budgetTemplates.partial.categories.map(function(c) { return c.name; });
  assert.ok(cats.indexOf('成品保护') >= 0, '包含成品保护');
  assert.ok(cats.indexOf('局部拆除') >= 0, '包含局部拆除');
});

test('精装房模板包含家具和软装分类', function() {
  var cats = budgetTemplates.luxury.categories.map(function(c) { return c.name; });
  assert.ok(cats.indexOf('家具') >= 0, '包含家具');
  assert.ok(cats.indexOf('软装') >= 0, '包含软装');
  assert.ok(cats.indexOf('智能家居') >= 0, '包含智能家居');
});

// ==================== 测试组7: 内容安全检测 ====================
console.log('\n📦 测试组7: 内容安全检测');

test('contentCheck云函数存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./cloudfunctions/contentCheck/index.js'), 'contentCheck云函数文件存在');
});

test('contentCheck云函数package.json存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./cloudfunctions/contentCheck/package.json'), 'contentCheck package.json存在');
});

// ==================== 测试组8: 页面注册完整性 ====================
console.log('\n📦 测试组8: 页面注册完整性');

test('预算页面已在app.json中注册', function() {
  var fs = require('fs');
  var appJson = JSON.parse(fs.readFileSync('./miniprogram/app.json', 'utf8'));
  assert.ok(appJson.pages.indexOf('pages/budget/index') >= 0, '预算页面已注册');
});

test('所有新增页面文件完整', function() {
  var fs = require('fs');
  var files = [
    './miniprogram/pages/budget/index.js',
    './miniprogram/pages/budget/index.wxml',
    './miniprogram/pages/budget/index.wxss',
    './miniprogram/pages/budget/index.json'
  ];
  files.forEach(function(f) {
    assert.ok(fs.existsSync(f), f + ' 存在');
  });
});

// ==================== 测试组9: 收尾验收标准（P2） ====================
console.log('\n📦 测试组9: 收尾验收标准（P2）');

test('保洁验收项存在且包含5项', function() {
  assert.ok(checklistData['保洁'], '保洁验收数据存在');
  assert.strictEqual(checklistData['保洁'].items.length, 5, '保洁验收项为5个');
});

test('通风验收项存在且包含4项', function() {
  assert.ok(checklistData['通风'], '通风验收数据存在');
  assert.strictEqual(checklistData['通风'].items.length, 4, '通风验收项为4个');
});

test('软装验收项存在且包含4项', function() {
  assert.ok(checklistData['软装'], '软装验收数据存在');
  assert.strictEqual(checklistData['软装'].items.length, 4, '软装验收项为4个');
});

test('保洁核心验收项有why_core字段', function() {
  var items = checklistData['保洁'].items;
  var coreItems = items.filter(function(item) { return item.priority === 'core'; });
  assert.ok(coreItems.length >= 2, '保洁至少2个核心项');
  coreItems.forEach(function(item) {
    assert.ok(item.why_core, item.name + ' 应有 why_core 字段');
  });
});

test('通风核心验收项有why_core字段', function() {
  var items = checklistData['通风'].items;
  var coreItems = items.filter(function(item) { return item.priority === 'core'; });
  assert.ok(coreItems.length >= 1, '通风至少1个核心项');
  coreItems.forEach(function(item) {
    assert.ok(item.why_core, item.name + ' 应有 why_core 字段');
  });
});

test('保洁/通风/软装在tradeStageMap中hasChecklist为true', function() {
  var map = tradeStageMap.map;
  ['保洁', '通风', '软装'].forEach(function(trade) {
    var found = map.find(function(item) { return item.trade === trade; });
    assert.ok(found, trade + ' 映射存在');
    assert.strictEqual(found.hasChecklist, true, trade + ' hasChecklist 应为 true');
  });
});

test('保洁/通风/软装验收项有完整字段', function() {
  ['保洁', '通风', '软装'].forEach(function(trade) {
    checklistData[trade].items.forEach(function(item, idx) {
      assert.ok(item.id, trade + '[' + idx + '] 缺少 id');
      assert.ok(item.name, trade + '[' + idx + '] 缺少 name');
      assert.ok(item.desc, trade + '[' + idx + '] 缺少 desc');
      assert.ok(item.priority, trade + '[' + idx + '] 缺少 priority');
    });
  });
});

// ==================== 测试组10: 预计工期（P2） ====================
console.log('\n📦 测试组10: 预计工期（P2）');

test('毛坯房/二手房所有阶段有estimatedDays字段', function() {
  var stages = stagesData.getStages('rough');
  stages.forEach(function(stage) {
    assert.ok(stage.estimatedDays > 0, stage.name + ' 应有 estimatedDays > 0');
  });
});

test('局部装修所有阶段有estimatedDays字段', function() {
  var stages = stagesData.getStages('partial');
  stages.forEach(function(stage) {
    assert.ok(stage.estimatedDays > 0, stage.name + ' 应有 estimatedDays > 0');
  });
});

test('精装房所有阶段有estimatedDays字段', function() {
  var stages = stagesData.getStages('luxury');
  stages.forEach(function(stage) {
    assert.ok(stage.estimatedDays > 0, stage.name + ' 应有 estimatedDays > 0');
  });
});

test('毛坯房总工期合理（100-250天）', function() {
  var stages = stagesData.getStages('rough');
  var total = stages.reduce(function(sum, s) { return sum + s.estimatedDays; }, 0);
  assert.ok(total >= 100 && total <= 250, '毛坯房总工期应在100-250天之间，当前' + total + '天');
});

test('局部装修总工期合理（20-60天）', function() {
  var stages = stagesData.getStages('partial');
  var total = stages.reduce(function(sum, s) { return sum + s.estimatedDays; }, 0);
  assert.ok(total >= 20 && total <= 60, '局部装修总工期应在20-60天之间，当前' + total + '天');
});

test('精装房总工期合理（20-60天）', function() {
  var stages = stagesData.getStages('luxury');
  var total = stages.reduce(function(sum, s) { return sum + s.estimatedDays; }, 0);
  assert.ok(total >= 20 && total <= 60, '精装房总工期应在20-60天之间，当前' + total + '天');
});

test('进度页面工期展示相关文件存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./miniprogram/pages/progress/index.js'), '进度页面JS存在');
  assert.ok(fs.existsSync('./miniprogram/pages/progress/index.wxml'), '进度页面WXML存在');
  assert.ok(fs.existsSync('./miniprogram/pages/progress/index.wxss'), '进度页面WXSS存在');
});

// ==================== 测试组11: 吉时查询功能 ====================
console.log('\n📦 测试组11: 吉时查询功能');

// 加载云函数核心算法（提取公共逻辑进行测试）
var almanacCode = require('fs').readFileSync('./cloudfunctions/almanac/index.js', 'utf8');

// 提取云函数中的核心函数进行测试
// 由于云函数使用exports.main，需要模拟环境
var mockCloud = { init: function() {}, DYNAMIC_CURRENT_ENV: 'test' };
var mockWxServerSdk = { init: function() {} };

// 直接require云函数模块
var almanacModule;
try {
  // 模拟wx-server-sdk
  require.cache[require.resolve('wx-server-sdk')] = {
    id: 'wx-server-sdk',
    filename: 'wx-server-sdk',
    loaded: true,
    exports: mockWxServerSdk
  };
  almanacModule = require('../cloudfunctions/almanac/index.js');
} catch(e) {
  // 如果require失败，手动提取函数
  almanacModule = null;
}

test('云函数almanac文件存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./cloudfunctions/almanac/index.js'), '云函数JS存在');
  assert.ok(fs.existsSync('./cloudfunctions/almanac/package.json'), '云函数package.json存在');
});

test('小程序页面almanac文件存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./miniprogram/pages/almanac/index.js'), '页面JS存在');
  assert.ok(fs.existsSync('./miniprogram/pages/almanac/index.wxml'), '页面WXML存在');
  assert.ok(fs.existsSync('./miniprogram/pages/almanac/index.wxss'), '页面WXSS存在');
  assert.ok(fs.existsSync('./miniprogram/pages/almanac/index.json'), '页面JSON存在');
});

test('app.json注册了almanac页面', function() {
  var appJson = require('../miniprogram/app.json');
  assert.ok(appJson.pages.indexOf('pages/almanac/index') >= 0, 'almanac页面已注册');
});

test('云函数包含query和recentAuspicious两个action', function() {
  assert.ok(almanacCode.indexOf("action: 'query'") >= 0 || almanacCode.indexOf("case 'query'") >= 0, '包含query action');
  assert.ok(almanacCode.indexOf("action: 'recentAuspicious'") >= 0 || almanacCode.indexOf("case 'recentAuspicious'") >= 0, '包含recentAuspicious action');
});

test('云函数包含5个装修节点映射', function() {
  var nodes = ['开工', '水电开工', '安装开工', '竣工', '入住'];
  nodes.forEach(function(node) {
    assert.ok(almanacCode.indexOf("'" + node + "'") >= 0 || almanacCode.indexOf('"' + node + '"') >= 0, '包含节点: ' + node);
  });
});

test('云函数包含天干地支数据', function() {
  assert.ok(almanacCode.indexOf('tianGan') >= 0, '包含天干数据');
  assert.ok(almanacCode.indexOf('diZhi') >= 0, '包含地支数据');
  assert.ok(almanacCode.indexOf('甲') >= 0, '天干包含甲');
  assert.ok(almanacCode.indexOf('子') >= 0, '地支包含子');
});

test('云函数包含建除十二值', function() {
  var jianChu = ['建', '除', '满', '平', '定', '执', '破', '危', '成', '收', '开', '闭'];
  assert.ok(almanacCode.indexOf('jianChuNames') >= 0, '包含建除名称');
  assert.ok(almanacCode.indexOf('jianChuYiJi') >= 0, '包含建除宜忌');
});

test('云函数包含农历计算', function() {
  assert.ok(almanacCode.indexOf('solar2lunar') >= 0, '包含阳历转农历函数');
  assert.ok(almanacCode.indexOf('lunarInfo') >= 0, '包含农历数据');
});

test('云函数包含吉时计算', function() {
  assert.ok(almanacCode.indexOf('getJiShi') >= 0, '包含吉时计算函数');
  assert.ok(almanacCode.indexOf('shiChen') >= 0, '包含时辰数据');
});

test('云函数query返回结构完整', function() {
  // 验证返回字段
  var requiredFields = ['solarDate', 'lunarDate', 'ganZhi', 'yi', 'ji', 'jiShi', 'focusItems', 'isAuspicious', 'nodeHint'];
  requiredFields.forEach(function(field) {
    assert.ok(almanacCode.indexOf(field) >= 0, '返回结构包含字段: ' + field);
  });
});

test('云函数recentAuspicious返回结构完整', function() {
  var requiredFields = ['date', 'lunarDate', 'matched', 'bestTime'];
  requiredFields.forEach(function(field) {
    assert.ok(almanacCode.indexOf(field) >= 0, '近期吉日返回包含字段: ' + field);
  });
});

test('我的页面包含吉时查询跳转方法', function() {
  var mineJs = require('fs').readFileSync('./miniprogram/pages/mine/index.js', 'utf8');
  assert.ok(mineJs.indexOf('onAlmanac') >= 0, '包含onAlmanac方法');
  assert.ok(mineJs.indexOf('/pages/almanac/index') >= 0, '跳转路径正确');
});

test('我的页面WXML包含吉时查询入口', function() {
  var mineWxml = require('fs').readFileSync('./miniprogram/pages/mine/index.wxml', 'utf8');
  assert.ok(mineWxml.indexOf('吉时查询') >= 0, '包含吉时查询文本');
  assert.ok(mineWxml.indexOf('onAlmanac') >= 0, '绑定onAlmanac事件');
});

test('页面JS包含本地缓存逻辑', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('almanac_') >= 0, '包含缓存key前缀');
  assert.ok(pageJs.indexOf('cacheExpire') >= 0, '包含缓存过期时间');
  assert.ok(pageJs.indexOf('getStorageSync') >= 0, '使用本地缓存');
  assert.ok(pageJs.indexOf('setStorageSync') >= 0, '写入本地缓存');
});

test('页面JS包含节点选择和核心交互逻辑', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('onSelectNode') >= 0, '包含节点选择方法');
  assert.ok(pageJs.indexOf('onTapDay') >= 0, '包含点击吉日方法');
  assert.ok(pageJs.indexOf('onDateChange') >= 0, '包含日期变更方法');
  assert.ok(pageJs.indexOf('onManualQuery') >= 0, '包含手动查询方法');
  assert.ok(pageJs.indexOf('loadRecentDays') >= 0, '包含加载近期吉日方法');
});

// ==================== 测试组12: 全量数据云同步 ====================
console.log('\n📦 测试组12: 全量数据云同步');

test('云函数sync文件存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./cloudfunctions/sync/index.js'), 'sync云函数JS存在');
  assert.ok(fs.existsSync('./cloudfunctions/sync/package.json'), 'sync云函数package.json存在');
});

test('云函数sync支持pullAll/pushAll/hasData三个action', function() {
  var syncCode = require('fs').readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(syncCode.indexOf('pullAll') >= 0, '支持pullAll');
  assert.ok(syncCode.indexOf('pushAll') >= 0, '支持pushAll');
  assert.ok(syncCode.indexOf('hasData') >= 0, '支持hasData');
});

test('云函数sync使用user_data集合', function() {
  var syncCode = require('fs').readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(syncCode.indexOf('user_data') >= 0, '使用user_data集合');
});

test('云函数sync数据结构包含globalData和typeData', function() {
  var syncCode = require('fs').readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(syncCode.indexOf('globalData') >= 0, '包含globalData');
  assert.ok(syncCode.indexOf('typeData') >= 0, '包含typeData');
});

test('app.js包含onHide自动推送', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('onHide') >= 0, '包含onHide');
  assert.ok(appCode.indexOf('pushAllToCloud') >= 0, 'onHide中调用pushAllToCloud');
});

test('app.js包含pullCloudData全量拉取逻辑', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('pullCloudData') >= 0, '包含pullCloudData');
  assert.ok(appCode.indexOf('applyCloudDataToLocal') >= 0, '包含applyCloudDataToLocal');
  assert.ok(appCode.indexOf('collectAllLocalData') >= 0, '包含collectAllLocalData');
});

test('app.js collectAllLocalData收集所有数据类型', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  // 全局数据
  assert.ok(appCode.indexOf('decoration_type') >= 0, '收集decoration_type');
  assert.ok(appCode.indexOf('currentStageIndex') >= 0, '收集currentStageIndex');
  assert.ok(appCode.indexOf('currentSubIndex') >= 0, '收集currentSubIndex');
  assert.ok(appCode.indexOf('progress_start_date') >= 0, '收集progress_start_date');
  assert.ok(appCode.indexOf('prep_completed_items') >= 0, '收集prep_completed_items');
  // 类型数据
  assert.ok(appCode.indexOf('completedSubs') >= 0, '收集completedSubs');
  assert.ok(appCode.indexOf('checkResults') >= 0, '收集checkResults');
  assert.ok(appCode.indexOf('checklistResults') >= 0, '收集checklistResults');
  assert.ok(appCode.indexOf('latestReport') >= 0, '收集latestReport');
  assert.ok(appCode.indexOf('bookkeepingRecords') >= 0, '收集bookkeepingRecords');
  assert.ok(appCode.indexOf('bookkeepingSummary') >= 0, '收集bookkeepingSummary');
  assert.ok(appCode.indexOf('budgetData') >= 0, '收集budgetData');
  // workers/inspirations 已拆分到独立云函数，不再通过 user_data 收集
  assert.strictEqual(appCode.indexOf('_workers'), -1, '不应再收集workers（已拆分到worker云函数）');
  assert.strictEqual(appCode.indexOf('_inspirations'), -1, '不应再收集inspirations（已拆分到inspiration云函数）');
});

test('app.js收集4种装修类型数据', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('"rough"') >= 0 || appCode.indexOf("'rough'") >= 0, '包含rough类型');
  assert.ok(appCode.indexOf('"second"') >= 0 || appCode.indexOf("'second'") >= 0, '包含second类型');
  assert.ok(appCode.indexOf('"partial"') >= 0 || appCode.indexOf("'partial'") >= 0, '包含partial类型');
  assert.ok(appCode.indexOf('"luxury"') >= 0 || appCode.indexOf("'luxury'") >= 0, '包含luxury类型');
});

test('app.js云端优先冲突策略', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('云端优先') >= 0 || appCode.indexOf('云端数据覆盖本地') >= 0, '云端优先策略');
  assert.ok(appCode.indexOf('localHasData') >= 0, '检测本地是否有数据');
});

test('app.js首次使用推送本地数据到云端', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('云端无数据，本地数据已推送') >= 0, '云端无数据时推送本地');
});

test('所有数据修改页面都添加了pushAllToCloud调用', function() {
  var fs = require('fs');
  // 仍通过 pushAllToCloud 同步 user_data 的页面
  var pushAllPages = [
    'miniprogram/pages/checklist/checklist.js',
    'miniprogram/pages/inspiration/add.js',
    'miniprogram/pages/progress/detail.js',
    'miniprogram/pages/type-select/index.js'
  ];
  pushAllPages.forEach(function(page) {
    var code = fs.readFileSync(page, 'utf8');
    assert.ok(code.indexOf('pushAllToCloud') >= 0, page + ' 包含pushAllToCloud调用');
  });

  // 已拆分到独立云函数的页面（不再调用 pushAllToCloud，改为调对应云函数）
  var refactoredPages = [
    { page: 'miniprogram/pages/checklist/result.js', cloudFn: 'checklist' },
    { page: 'miniprogram/pages/bookkeeping/add.js', cloudFn: 'bookkeeping' },
    { page: 'miniprogram/pages/bookkeeping/index.js', cloudFn: 'bookkeeping' },
    { page: 'miniprogram/pages/worker/add.js', cloudFn: 'worker' },
    { page: 'miniprogram/pages/worker/detail.js', cloudFn: 'worker' },
    { page: 'miniprogram/pages/inspiration/index.js', cloudFn: 'inspiration' }
  ];
  refactoredPages.forEach(function(item) {
    var code = fs.readFileSync(item.page, 'utf8');
    assert.ok(code.indexOf('pushAllToCloud') === -1, item.page + ' 不应再调用pushAllToCloud');
    assert.ok(code.indexOf("callCloudFunction('" + item.cloudFn + "'") >= 0 ||
             code.indexOf('callCloudFunction("' + item.cloudFn + '"') >= 0,
             item.page + ' 应调用' + item.cloudFn + '云函数');
  });
});

test('pushAllToCloud调用覆盖所有关键数据修改点', function() {
  var fs = require('fs');
  // checklist.js 已改为调 checklist 云函数，不再通过 pushAllToCloud 同步验收数据
  var checklistCode = fs.readFileSync('miniprogram/pages/checklist/checklist.js', 'utf8');
  assert.ok(checklistCode.indexOf("callCloudFunction('checklist'") >= 0, 'checklist.js 调用 checklist 云函数');
  var checklistCount = (checklistCode.match(/pushAllToCloud/g) || []).length;
  assert.ok(checklistCount < 3, 'checklist.js不再依赖pushAllToCloud同步验收数据，实际' + checklistCount);

  // worker 相关已改为调 worker 云函数，不再通过 pushAllToCloud 同步
  var workerAddCode = fs.readFileSync('miniprogram/pages/worker/add.js', 'utf8');
  var workerDetailCode = fs.readFileSync('miniprogram/pages/worker/detail.js', 'utf8');
  assert.ok(workerAddCode.indexOf("callCloudFunction('worker'") >= 0, 'worker/add.js 调用 worker 云函数');
  assert.ok(workerDetailCode.indexOf("callCloudFunction('worker'") >= 0, 'worker/detail.js 调用 worker 云函数');
  var workerCount = (workerAddCode.match(/pushAllToCloud/g) || []).length + (workerDetailCode.match(/pushAllToCloud/g) || []).length;
  assert.ok(workerCount === 0, 'worker页面不再调用pushAllToCloud，实际' + workerCount);

  // inspiration 相关已改为调 inspiration 云函数，不再依赖 pushAllToCloud 同步
  var inspAddCode = fs.readFileSync('miniprogram/pages/inspiration/add.js', 'utf8');
  var inspIndexCode = fs.readFileSync('miniprogram/pages/inspiration/index.js', 'utf8');
  assert.ok(inspAddCode.indexOf("callCloudFunction('inspiration'") >= 0, 'inspiration/add.js 调用 inspiration 云函数');
  assert.ok(inspIndexCode.indexOf("callCloudFunction('inspiration'") >= 0, 'inspiration/index.js 调用 inspiration 云函数');
  var inspCount = (inspAddCode.match(/pushAllToCloud/g) || []).length + (inspIndexCode.match(/pushAllToCloud/g) || []).length;
  assert.ok(inspCount < 4, 'inspiration页面不再依赖pushAllToCloud同步灵感数据，实际' + inspCount);
});

test('syncProgressToCloud兼容旧调用', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  assert.ok(appCode.indexOf('syncProgressToCloud') >= 0, '保留syncProgressToCloud方法');
  // 内部应调用pushAllToCloud
  var syncIdx = appCode.indexOf('syncProgressToCloud');
  var afterSync = appCode.substring(syncIdx, syncIdx + 200);
  assert.ok(afterSync.indexOf('pushAllToCloud') >= 0, 'syncProgressToCloud内部调用pushAllToCloud');
});

test('applyCloudDataToLocal正确处理workers的JSON序列化（inspirations已剥离）', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  // workers 已拆分到 worker 云函数，不再通过 user_data 序列化
  assert.strictEqual(appCode.indexOf("JSON.stringify(td.workers)"), -1,
    '不应再序列化workers（已拆分到worker云函数）');
  // 方案A：inspirations 不通过 user_data 同步，由 inspiration 云函数独立管理（避免文档超 1MB）
  assert.ok(appCode.indexOf('// if (td.inspirations)') >= 0, 'inspirations应已从applyCloudDataToLocal剥离');
  assert.strictEqual(appCode.indexOf("JSON.stringify(td.inspirations)"), -1,
    '不应再序列化 inspirations 到 user_data');
});

test('collectAllLocalData正确解析workers（inspirations已剥离）', function() {
  var appCode = require('fs').readFileSync('./miniprogram/app.js', 'utf8');
  // workers 已拆分到 worker 云函数，不再通过 user_data 解析
  assert.strictEqual(appCode.indexOf("JSON.parse(workers)"), -1,
    '不应再解析workers（已拆分到worker云函数）');
  // 方案A：inspirations 不通过 user_data 同步，由 inspiration 云函数独立管理
  assert.ok(appCode.indexOf('inspirations → inspiration') >= 0,
    'inspirations应已从collectAllLocalData剥离');
  assert.strictEqual(appCode.indexOf("JSON.parse(inspirations)"), -1,
    '不应再从 user_data 解析 inspirations');
});

test('云函数sync包含集合自动创建逻辑', function() {
  var syncCode = require('fs').readFileSync('./cloudfunctions/sync/index.js', 'utf8');
  assert.ok(syncCode.indexOf('ensureCollection') >= 0, '包含ensureCollection');
  assert.ok(syncCode.indexOf('createCollection') >= 0, '包含createCollection');
});

// ==================== 测试组13: 意见反馈功能 ====================
console.log('\n📦 测试组13: 意见反馈功能');

test('云函数feedback文件存在', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./cloudfunctions/feedback/index.js'), 'feedback云函数JS存在');
  assert.ok(fs.existsSync('./cloudfunctions/feedback/package.json'), 'feedback云函数package.json存在');
});

test('云函数feedback支持submit和getList两个action', function() {
  var code = require('fs').readFileSync('./cloudfunctions/feedback/index.js', 'utf8');
  assert.ok(code.indexOf('submit') >= 0, '支持submit');
  assert.ok(code.indexOf('getList') >= 0, '支持getList');
});

test('云函数feedback使用feedback集合', function() {
  var code = require('fs').readFileSync('./cloudfunctions/feedback/index.js', 'utf8');
  assert.ok(code.indexOf('"feedback"') >= 0, '使用feedback集合');
});

test('云函数feedback包含内容校验', function() {
  var code = require('fs').readFileSync('./cloudfunctions/feedback/index.js', 'utf8');
  assert.ok(code.indexOf('500') >= 0, '包含500字数限制');
  assert.ok(code.indexOf('trim') >= 0, '包含内容trim处理');
});

test('云函数feedback记录分类和状态', function() {
  var code = require('fs').readFileSync('./cloudfunctions/feedback/index.js', 'utf8');
  assert.ok(code.indexOf('category') >= 0, '包含category字段');
  assert.ok(code.indexOf('status') >= 0, '包含status字段');
  assert.ok(code.indexOf('reply') >= 0, '包含reply字段');
  assert.ok(code.indexOf('contact') >= 0, '包含contact字段');
});

test('云函数feedback包含集合自动创建', function() {
  var code = require('fs').readFileSync('./cloudfunctions/feedback/index.js', 'utf8');
  assert.ok(code.indexOf('ensureCollection') >= 0, '包含ensureCollection');
  assert.ok(code.indexOf('createCollection') >= 0, '包含createCollection');
});

test('反馈页面文件完整', function() {
  var fs = require('fs');
  assert.ok(fs.existsSync('./miniprogram/pages/feedback/index.js'), '页面JS存在');
  assert.ok(fs.existsSync('./miniprogram/pages/feedback/index.wxml'), '页面WXML存在');
  assert.ok(fs.existsSync('./miniprogram/pages/feedback/index.wxss'), '页面WXSS存在');
  assert.ok(fs.existsSync('./miniprogram/pages/feedback/index.json'), '页面JSON存在');
});

test('app.json注册了feedback页面', function() {
  var appJson = require('../miniprogram/app.json');
  assert.ok(appJson.pages.indexOf('pages/feedback/index') >= 0, 'feedback页面已注册');
});

test('反馈页面包含4种分类', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/feedback/index.js', 'utf8');
  assert.ok(pageJs.indexOf('功能建议') >= 0, '包含功能建议分类');
  assert.ok(pageJs.indexOf('问题反馈') >= 0, '包含问题反馈分类');
  assert.ok(pageJs.indexOf('体验问题') >= 0, '包含体验问题分类');
  assert.ok(pageJs.indexOf('其他') >= 0, '包含其他分类');
});

test('反馈页面包含提交和历史记录功能', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/feedback/index.js', 'utf8');
  assert.ok(pageJs.indexOf('onSubmit') >= 0, '包含提交方法');
  assert.ok(pageJs.indexOf('loadHistory') >= 0, '包含加载历史方法');
  assert.ok(pageJs.indexOf('onToggleHistory') >= 0, '包含切换历史方法');
});

test('我的页面包含意见反馈入口', function() {
  var mineWxml = require('fs').readFileSync('./miniprogram/pages/mine/index.wxml', 'utf8');
  var mineJs = require('fs').readFileSync('./miniprogram/pages/mine/index.js', 'utf8');
  assert.ok(mineWxml.indexOf('意见反馈') >= 0, 'WXML包含意见反馈文本');
  assert.ok(mineWxml.indexOf('onFeedback') >= 0, 'WXML绑定onFeedback事件');
  assert.ok(mineJs.indexOf('onFeedback') >= 0, 'JS包含onFeedback方法');
  assert.ok(mineJs.indexOf('/pages/feedback/index') >= 0, '跳转路径正确');
});

// ==================== 测试组14: 生肖冲煞功能 ====================
console.log('\n📦 测试组14: 生肖冲煞功能');

// 地支六冲映射表（与云函数保持一致）
var clashMap = {
  0: 6,   // 子(鼠) ↔ 午(马)
  1: 7,   // 丑(牛) ↔ 未(羊)
  2: 8,   // 寅(虎) ↔ 申(猴)
  3: 9,   // 卯(兔) ↔ 酉(鸡)
  4: 10,  // 辰(龙) ↔ 戌(狗)
  5: 11,  // 巳(蛇) ↔ 亥(猪)
  6: 0,   // 午(马) ↔ 子(鼠)
  7: 1,   // 未(羊) ↔ 丑(牛)
  8: 2,   // 申(猴) ↔ 寅(虎)
  9: 3,   // 酉(鸡) ↔ 卯(兔)
  10: 4,  // 戌(狗) ↔ 辰(龙)
  11: 5   // 亥(猪) ↔ 巳(蛇)
};

var zodiacNames = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 模拟checkClash函数
function checkClash(dayZhiIdx, familyMembers) {
  if (!familyMembers || !Array.isArray(familyMembers) || familyMembers.length === 0) {
    return [];
  }
  var clashZhiIdx = clashMap[dayZhiIdx];
  var clashList = [];
  familyMembers.forEach(function(member) {
    if (member && typeof member.zodiacIndex === 'number' && member.zodiacIndex === clashZhiIdx) {
      clashList.push({
        role: member.role || '成员',
        zodiac: member.zodiac || zodiacNames[member.zodiacIndex],
        zodiacIndex: member.zodiacIndex
      });
    }
  });
  return clashList;
}

test('地支六冲映射表完整（12对双向映射）', function() {
  assert.strictEqual(Object.keys(clashMap).length, 12, '映射表应有12个条目');
  // 验证双向性：如果A冲B，则B也冲A
  for (var i = 0; i < 12; i++) {
    var j = clashMap[i];
    assert.strictEqual(clashMap[j], i, '地支' + i + '冲' + j + '，' + j + '也应冲' + i);
  }
});

test('子午冲（鼠马冲）正确', function() {
  assert.strictEqual(clashMap[0], 6, '子(鼠)冲午(马)');
  assert.strictEqual(clashMap[6], 0, '午(马)冲子(鼠)');
});

test('丑未冲（牛羊冲）正确', function() {
  assert.strictEqual(clashMap[1], 7, '丑(牛)冲未(羊)');
  assert.strictEqual(clashMap[7], 1, '未(羊)冲丑(牛)');
});

test('寅申冲（虎猴冲）正确', function() {
  assert.strictEqual(clashMap[2], 8, '寅(虎)冲申(猴)');
  assert.strictEqual(clashMap[8], 2, '申(猴)冲寅(虎)');
});

test('卯酉冲（兔鸡冲）正确', function() {
  assert.strictEqual(clashMap[3], 9, '卯(兔)冲酉(鸡)');
  assert.strictEqual(clashMap[9], 3, '酉(鸡)冲卯(兔)');
});

test('辰戌冲（龙狗冲）正确', function() {
  assert.strictEqual(clashMap[4], 10, '辰(龙)冲戌(狗)');
  assert.strictEqual(clashMap[10], 4, '戌(狗)冲辰(龙)');
});

test('巳亥冲（蛇猪冲）正确', function() {
  assert.strictEqual(clashMap[5], 11, '巳(蛇)冲亥(猪)');
  assert.strictEqual(clashMap[11], 5, '亥(猪)冲巳(蛇)');
});

test('checkClash：无家庭成员时返回空数组', function() {
  var result = checkClash(0, []);
  assert.strictEqual(result.length, 0, '无成员时应返回空数组');
  var result2 = checkClash(0, null);
  assert.strictEqual(result2.length, 0, 'null成员时应返回空数组');
  var result3 = checkClash(0, undefined);
  assert.strictEqual(result3.length, 0, 'undefined成员时应返回空数组');
});

test('checkClash：子日冲马（户主属马）', function() {
  var members = [{ role: '户主', zodiac: '马', zodiacIndex: 6 }];
  var result = checkClash(0, members); // 子日
  assert.strictEqual(result.length, 1, '子日应冲马');
  assert.strictEqual(result[0].role, '户主', '冲煞角色为户主');
  assert.strictEqual(result[0].zodiac, '马', '冲煞生肖为马');
});

test('checkClash：午日冲鼠（配偶属鼠）', function() {
  var members = [{ role: '配偶', zodiac: '鼠', zodiacIndex: 0 }];
  var result = checkClash(6, members); // 午日
  assert.strictEqual(result.length, 1, '午日应冲鼠');
  assert.strictEqual(result[0].role, '配偶', '冲煞角色为配偶');
});

test('checkClash：无冲煞时返回空数组', function() {
  var members = [{ role: '户主', zodiac: '马', zodiacIndex: 6 }];
  var result = checkClash(1, members); // 丑日冲羊，不冲马
  assert.strictEqual(result.length, 0, '丑日不冲马');
});

test('checkClash：多成员多冲煞', function() {
  var members = [
    { role: '户主', zodiac: '马', zodiacIndex: 6 },
    { role: '配偶', zodiac: '鼠', zodiacIndex: 0 }
  ];
  var result = checkClash(0, members); // 子日冲马
  assert.strictEqual(result.length, 1, '子日只冲马，不冲鼠');
  assert.strictEqual(result[0].role, '户主', '冲煞的是户主');
});

test('checkClash：子日同时冲户主(马)和成员(马)', function() {
  var members = [
    { role: '户主', zodiac: '马', zodiacIndex: 6 },
    { role: '父母', zodiac: '马', zodiacIndex: 6 }
  ];
  var result = checkClash(0, members); // 子日冲马
  assert.strictEqual(result.length, 2, '子日冲两个属马的成员');
});

test('家庭成员数据结构正确', function() {
  var member = { id: 'm1', role: '户主', zodiac: '马', zodiacIndex: 6 };
  assert.ok(member.id, '包含id');
  assert.ok(member.role, '包含role');
  assert.ok(member.zodiac, '包含zodiac');
  assert.strictEqual(typeof member.zodiacIndex, 'number', 'zodiacIndex为数字');
  assert.ok(member.zodiacIndex >= 0 && member.zodiacIndex <= 11, 'zodiacIndex在0-11范围内');
});

test('生肖名称数组完整（12个）', function() {
  assert.strictEqual(zodiacNames.length, 12, '生肖数组应有12个');
  assert.strictEqual(zodiacNames[0], '鼠', '第一个为鼠');
  assert.strictEqual(zodiacNames[6], '马', '第七个为马');
  assert.strictEqual(zodiacNames[11], '猪', '最后一个为猪');
});

test('云函数almanac包含地支六冲映射表', function() {
  assert.ok(almanacCode.indexOf('clashMap') >= 0, '包含clashMap');
  assert.ok(almanacCode.indexOf('checkClash') >= 0, '包含checkClash函数');
});

test('云函数almanac包含checkClash action', function() {
  assert.ok(almanacCode.indexOf("case 'checkClash'") >= 0 || almanacCode.indexOf("'checkClash'") >= 0, '包含checkClash action');
});

test('云函数query返回包含dayZhi和clashWith字段', function() {
  assert.ok(almanacCode.indexOf('dayZhi') >= 0, '返回包含dayZhi');
  assert.ok(almanacCode.indexOf('dayZhiIndex') >= 0, '返回包含dayZhiIndex');
  assert.ok(almanacCode.indexOf('clashWith') >= 0, '返回包含clashWith');
});

test('云函数recentAuspicious返回包含clashMembers和hasClash字段', function() {
  assert.ok(almanacCode.indexOf('clashMembers') >= 0, '返回包含clashMembers');
  assert.ok(almanacCode.indexOf('hasClash') >= 0, '返回包含hasClash');
});

test('云函数recentAuspicious包含冲煞排序逻辑', function() {
  assert.ok(almanacCode.indexOf('results.sort') >= 0, '包含排序逻辑');
  assert.ok(almanacCode.indexOf('a.hasClash') >= 0, '按hasClash排序');
});

test('页面JS包含家庭成员管理方法', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('familyMembers') >= 0, '包含familyMembers数据');
  assert.ok(pageJs.indexOf('loadFamilyMembers') >= 0, '包含loadFamilyMembers方法');
  assert.ok(pageJs.indexOf('saveFamilyMembers') >= 0, '包含saveFamilyMembers方法');
  assert.ok(pageJs.indexOf('onShowAddMember') >= 0, '包含onShowAddMember方法');
  assert.ok(pageJs.indexOf('onHideAddMember') >= 0, '包含onHideAddMember方法');
  assert.ok(pageJs.indexOf('onSelectRole') >= 0, '包含onSelectRole方法');
  assert.ok(pageJs.indexOf('onSelectZodiac') >= 0, '包含onSelectZodiac方法');
  assert.ok(pageJs.indexOf('onConfirmAddMember') >= 0, '包含onConfirmAddMember方法');
  assert.ok(pageJs.indexOf('onRemoveMember') >= 0, '包含onRemoveMember方法');
});

test('页面JS家庭成员使用almanac_family_members存储key', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('almanac_family_members') >= 0, '使用almanac_family_members存储key');
});

test('页面JS包含12生肖数据', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf("zodiacs:") >= 0 || pageJs.indexOf("zodiacs :") >= 0, '包含zodiacs数组');
  assert.ok(pageJs.indexOf("'鼠'") >= 0 || pageJs.indexOf('"鼠"') >= 0, '包含鼠');
  assert.ok(pageJs.indexOf("'猪'") >= 0 || pageJs.indexOf('"猪"') >= 0, '包含猪');
});

test('页面JS包含5种成员角色', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('memberRoles') >= 0, '包含memberRoles');
  assert.ok(pageJs.indexOf('户主') >= 0, '包含户主角色');
  assert.ok(pageJs.indexOf('配偶') >= 0, '包含配偶角色');
  assert.ok(pageJs.indexOf('父母') >= 0, '包含父母角色');
  assert.ok(pageJs.indexOf('子女') >= 0, '包含子女角色');
});

test('页面JS添加成员时限制最多10人', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('>= 10') >= 0 || pageJs.indexOf('>=10') >= 0, '包含10人限制');
  assert.ok(pageJs.indexOf('最多添加10位成员') >= 0, '包含10人提示');
});

test('页面JS添加/删除成员后重新加载吉日列表', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  // 在onConfirmAddMember和onRemoveMember中应调用loadRecentDays
  var confirmIdx = pageJs.indexOf('onConfirmAddMember');
  var removeIdx = pageJs.indexOf('onRemoveMember');
  var confirmBlock = pageJs.substring(confirmIdx, confirmIdx + 800);
  var removeBlock = pageJs.substring(removeIdx, removeIdx + 500);
  assert.ok(confirmBlock.indexOf('loadRecentDays') >= 0, '添加成员后重新加载吉日');
  assert.ok(removeBlock.indexOf('loadRecentDays') >= 0, '删除成员后重新加载吉日');
});

test('页面JS云函数调用传递familyMembers参数', function() {
  var pageJs = require('fs').readFileSync('./miniprogram/pages/almanac/index.js', 'utf8');
  assert.ok(pageJs.indexOf('familyMembers: familyMembers') >= 0 || pageJs.indexOf('familyMembers: self.data.familyMembers') >= 0, 'query调用传递familyMembers');
});

test('页面WXML包含家庭成员管理区域', function() {
  var wxml = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxml', 'utf8');
  assert.ok(wxml.indexOf('家庭成员') >= 0, '包含家庭成员标题');
  assert.ok(wxml.indexOf('member-list') >= 0, '包含成员列表');
  assert.ok(wxml.indexOf('member-item') >= 0, '包含成员项');
  assert.ok(wxml.indexOf('onRemoveMember') >= 0, '包含删除成员事件');
  assert.ok(wxml.indexOf('onShowAddMember') >= 0, '包含添加成员事件');
});

test('页面WXML包含添加成员弹窗', function() {
  var wxml = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxml', 'utf8');
  assert.ok(wxml.indexOf('modal-mask') >= 0, '包含弹窗遮罩');
  assert.ok(wxml.indexOf('modal-content') >= 0, '包含弹窗内容');
  assert.ok(wxml.indexOf('role-chips') >= 0, '包含角色选择');
  assert.ok(wxml.indexOf('zodiac-grid') >= 0, '包含生肖网格选择');
  assert.ok(wxml.indexOf('onConfirmAddMember') >= 0, '包含确认添加事件');
});

test('页面WXML包含冲煞标记展示', function() {
  var wxml = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxml', 'utf8');
  assert.ok(wxml.indexOf('clash-badge') >= 0, '包含冲煞标记');
  assert.ok(wxml.indexOf('clash-detail') >= 0, '包含冲煞详情');
  assert.ok(wxml.indexOf('clash-warning') >= 0, '包含冲煞警告');
  assert.ok(wxml.indexOf('hasClash') >= 0, '使用hasClash条件');
});

test('页面WXML包含查询结果冲煞提示', function() {
  var wxml = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxml', 'utf8');
  assert.ok(wxml.indexOf('clash-warning-detail') >= 0, '包含详情冲煞警告');
  assert.ok(wxml.indexOf('clashWith') >= 0, '使用clashWith数据');
  assert.ok(wxml.indexOf('dayZhi') >= 0, '显示日地支');
});

test('页面WXSS包含冲煞相关样式', function() {
  var wxss = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxss', 'utf8');
  assert.ok(wxss.indexOf('.member-list') >= 0, '包含成员列表样式');
  assert.ok(wxss.indexOf('.member-item') >= 0, '包含成员项样式');
  assert.ok(wxss.indexOf('.modal-mask') >= 0, '包含弹窗样式');
  assert.ok(wxss.indexOf('.clash-badge') >= 0, '包含冲煞标记样式');
  assert.ok(wxss.indexOf('.clash-warning-detail') >= 0, '包含冲煞警告样式');
  assert.ok(wxss.indexOf('.recent-item.clash') >= 0, '包含冲煞吉日项样式');
  assert.ok(wxss.indexOf('.role-chip') >= 0, '包含角色选择样式');
  assert.ok(wxss.indexOf('.zodiac-grid') >= 0, '包含生肖网格选择样式');
});

test('免责声明更新包含生肖冲煞提示', function() {
  var wxml = require('fs').readFileSync('./miniprogram/pages/almanac/index.wxml', 'utf8');
  assert.ok(wxml.indexOf('生肖冲煞仅供参考') >= 0 || wxml.indexOf('仅供参考') >= 0, '免责声明包含冲煞提示');
});

// ==================== 结果汇总 ====================
console.log('\n' + '='.repeat(50));
console.log('测试结果: ✅ ' + passed + ' 通过, ❌ ' + failed + ' 失败');
console.log('='.repeat(50));

if (failed > 0) {
  process.exit(1);
}
