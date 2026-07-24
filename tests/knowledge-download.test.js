/**
 * 装明白 - 知识库下载功能 单元测试 + 回归测试
 * 运行：node tests/knowledge-download.test.js
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var pass = 0, fail = 0;
var failures = [];

function ok(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('  ✅ ' + name);
  } else {
    fail++;
    failures.push(name + (detail ? ' (' + detail + ')' : ''));
    console.log('  ❌ ' + name + (detail ? ' -> ' + detail : ''));
  }
}

function loadModule(relPath) {
  // 清除缓存以支持重复加载
  var abs = path.resolve(ROOT, relPath);
  delete require.cache[require.resolve(abs)];
  return require(abs);
}

console.log('\n========== 装明白知识库下载功能测试 ==========\n');

// ===== 1. 数据文件加载测试 =====
console.log('[1] 数据文件加载测试');
var knowledgeCategories = loadModule('miniprogram/data/knowledgeCategories.js');
ok('knowledgeCategories.js 可加载', Array.isArray(knowledgeCategories) && knowledgeCategories.length === 18);

var knowledgeProducts = loadModule('miniprogram/data/knowledgeProducts.js');
ok('knowledgeProducts.js 可加载', Array.isArray(knowledgeProducts) && knowledgeProducts.length === 19);

var knowledgeBase = loadModule('miniprogram/data/knowledgeBase.js');
ok('knowledgeBase.js 可加载', typeof knowledgeBase === 'object' && knowledgeBase !== null);

var checklist = loadModule('miniprogram/data/checklist.js');
ok('checklist.js 可加载', typeof checklist === 'object');

var subStageDetails = loadModule('miniprogram/data/subStageDetails.js');
ok('subStageDetails.js 可加载', typeof subStageDetails === 'object');

var softFurnishing = loadModule('miniprogram/data/softFurnishing.js');
ok('softFurnishing.js 可加载', typeof softFurnishing === 'object' && Array.isArray(softFurnishing.categories));

// ===== 2. knowledgeCategories 元数据完整性 =====
console.log('\n[2] knowledgeCategories 元数据完整性');
var requiredFields = ['id', 'name', 'icon', 'count', 'desc', 'color', 'dataSource'];
var validDataSources = ['checklist', 'knowledgeBase', 'subStageDetails', 'softFurnishing'];
var allFieldsOk = true;
knowledgeCategories.forEach(function (cat) {
  requiredFields.forEach(function (f) {
    if (cat[f] === undefined || cat[f] === null || cat[f] === '') allFieldsOk = false;
  });
  if (validDataSources.indexOf(cat.dataSource) === -1) allFieldsOk = false;
});
ok('所有18分类含必需字段且dataSource合法', allFieldsOk);

ok('分类ID 1-18 连续', knowledgeCategories.every(function (c, i) { return c.id === i + 1; }));

// dataSource 分布
var dsCount = {};
knowledgeCategories.forEach(function (c) { dsCount[c.dataSource] = (dsCount[c.dataSource] || 0) + 1; });
ok('checklist 数据源=1个（①大类）', dsCount.checklist === 1);
ok('knowledgeBase 数据源=15个（②-⑯大类）', dsCount.knowledgeBase === 15);
ok('subStageDetails 数据源=1个（⑰大类）', dsCount.subStageDetails === 1);
ok('softFurnishing 数据源=1个（⑱大类）', dsCount.softFurnishing === 1);

// ===== 3. knowledgeProducts 商品定义完整性 =====
console.log('\n[3] knowledgeProducts 商品定义完整性');
ok('商品数=19（18分类+1合集）', knowledgeProducts.length === 19);
var allProductFieldsOk = knowledgeProducts.every(function (p) {
  return p.id && p.name && p.desc && p.categoryId !== undefined;
});
ok('所有商品含必需字段', allProductFieldsOk);

// 商品ID唯一性
var productIds = {};
knowledgeProducts.forEach(function (p) { productIds[p.id] = (productIds[p.id] || 0) + 1; });
var idsUnique = Object.keys(productIds).every(function (k) { return productIds[k] === 1; });
ok('商品ID唯一', idsUnique);

// 合集商品存在
ok('全量合集商品存在', !!knowledgeProducts.find(function (p) { return p.id === 'knowledge_all' && p.categoryId === 0; }));

// getProductByCategory 方法
ok('getProductByCategory 是函数', typeof knowledgeProducts.getProductByCategory === 'function');
ok('getProductByCategory(1) 返回 cat_1 商品', knowledgeProducts.getProductByCategory(1).id === 'knowledge_cat_1');
ok('getProductByCategory(0) 返回合集商品', knowledgeProducts.getProductByCategory(0).id === 'knowledge_all');
ok('getProductByCategory(999) 返回 null', knowledgeProducts.getProductByCategory(999) === null);

// 每个分类都有对应商品
var allCategoriesHaveProduct = knowledgeCategories.every(function (cat) {
  var p = knowledgeProducts.getProductByCategory(cat.id);
  return p && p.categoryId === cat.id;
});
ok('每个分类都有对应下载商品', allCategoriesHaveProduct);

// ===== 4. knowledgeBase 知识点数量校验 =====
console.log('\n[4] knowledgeBase 知识点数量校验');
var expectedCounts = {
  2: 8, 3: 7, 4: 9, 5: 8, 6: 10, 7: 8, 8: 8, 9: 10,
  10: 8, 11: 9, 12: 8, 13: 8, 14: 10, 15: 7, 16: 7
};
var totalKbItems = 0;
var countOk = true;
Object.keys(expectedCounts).forEach(function (cid) {
  var key = 'cat_' + cid;
  var catData = knowledgeBase[key];
  if (!catData) {
    ok('cat_' + cid + ' 存在', false, '缺失');
    countOk = false;
    return;
  }
  var actual = catData.items ? catData.items.length : 0;
  var expected = expectedCounts[cid];
  totalKbItems += actual;
  if (actual !== expected) {
    ok('cat_' + cid + ' 知识点数=' + actual + '（期望' + expected + '）', false, actual + '!=' + expected);
    countOk = false;
  }
});
ok('②-⑯大类知识点数量全部匹配', countOk);
ok('②-⑯大类知识点总数=125', totalKbItems === 125, '实际' + totalKbItems);

// ===== 5. knowledgeBase 知识点字段完整性 =====
console.log('\n[5] knowledgeBase 知识点字段完整性');
var fieldOk = true;
var sampleChecked = 0;
Object.keys(knowledgeBase).forEach(function (key) {
  var catData = knowledgeBase[key];
  if (!catData.items) return;
  catData.items.forEach(function (it) {
    sampleChecked++;
    if (!it.id || !it.title || !it.summary || !it.problem || !it.solution) fieldOk = false;
    if (!Array.isArray(it.tips)) fieldOk = false;
    // ID格式校验 kb_{categoryId}_{序号}
    var parts = it.id.split('_');
    if (parts.length !== 3 || parts[0] !== 'kb') fieldOk = false;
  });
});
ok('检查' + sampleChecked + '个知识点字段完整', fieldOk);

// ===== 6. 甲醛限值专项校验（GB/T 18883-2022 ≤0.08） =====
console.log('\n[6] 甲醛限值专项校验');
var cat10 = knowledgeBase['cat_10'];
var formaldehydeContent = JSON.stringify(cat10);
ok('cat_10 引用 0.08mg/m³', formaldehydeContent.indexOf('0.08') !== -1);
ok('cat_10 不含错误的 0.10mg/m³', formaldehydeContent.indexOf('0.10') === -1);
ok('cat_10 引用 GB/T 18883', formaldehydeContent.indexOf('18883') !== -1);

// ===== 7. 云函数返回格式测试 =====
console.log('\n[7] 云函数返回格式测试');

// createDownloadUrl
var createDownloadUrl = loadModule('cloudfunctions/createDownloadUrl/index.js');
ok('createDownloadUrl.main 是函数', typeof createDownloadUrl.main === 'function');

// async 函数返回 Promise，需同步等待
async function testCloudFunctions() {
  // 测试缺少productId
  var res1 = await createDownloadUrl.main({});
  ok('缺少productId返回 success=false', res1.success === false && res1.message);

  // 测试无效productId
  var res2 = await createDownloadUrl.main({ productId: 'invalid_id' });
  ok('无效productId返回 success=false', res2.success === false && res2.message);

  // 测试18个有效productId
  var allUrlsOk = true;
  var urlCount = 0;
  for (var i = 1; i <= 18; i++) {
    var pid = 'knowledge_cat_' + i;
    var res = await createDownloadUrl.main({ productId: pid });
    if (!res.success || !res.url || res.url.indexOf('.pdf') === -1) {
      allUrlsOk = false;
      ok(pid + ' 返回有效URL', false, JSON.stringify(res));
    } else {
      urlCount++;
    }
  }
  ok('18个分类商品全部返回有效PDF URL', allUrlsOk, urlCount + '/18');

  // 测试合集商品
  var resAll = await createDownloadUrl.main({ productId: 'knowledge_all' });
  ok('knowledge_all 返回 success=false（合集无单独PDF）', resAll.success === false);

  // 返回结构校验
  var res3 = await createDownloadUrl.main({ productId: 'knowledge_cat_1' });
  ok('返回含 expiredAt 字段', typeof res3.expiredAt === 'number');
  ok('返回含 productId 字段', res3.productId === 'knowledge_cat_1');

  // recordDownload（无法完整测试，验证结构）
  var recordDownload = loadModule('cloudfunctions/recordDownload/index.js');
  ok('recordDownload.main 是函数', typeof recordDownload.main === 'function');
  var recRes = await recordDownload.main({});
  ok('recordDownload 缺少productId返回 success=false', recRes.success === false);

  // getMyDownloads（无法完整测试云数据库，验证结构）
  var getMyDownloads = loadModule('cloudfunctions/getMyDownloads/index.js');
  ok('getMyDownloads.main 是函数', typeof getMyDownloads.main === 'function');

  // ===== 14. PDF URL 编码校验 =====
  console.log('\n[14] PDF URL 编码校验');
  var ossBase = 'https://bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/';
  var allUrlsValid = true;
  var decodedNames = [];
  for (var i = 1; i <= 18; i++) {
    var r = await createDownloadUrl.main({ productId: 'knowledge_cat_' + i });
    if (!r.success) { allUrlsValid = false; continue; }
    // URL 必须以 ossBase 开头并以 .pdf 结尾
    if (r.url.indexOf(ossBase) !== 0 || r.url.indexOf('.pdf') === -1) {
      allUrlsValid = false;
    }
    // 验证可解码
    try {
      var decoded = decodeURIComponent(r.url);
      decodedNames.push(decoded.split('-').pop().replace('.pdf', ''));
    } catch (e) {
      allUrlsValid = false;
    }
  }
  ok('18个PDF URL 格式合法且可解码', allUrlsValid);

  // 特别校验 cat_16 的"庭"字编码（历史bug：曾错为 %E5%AD%AD）
  var cat16Res = await createDownloadUrl.main({ productId: 'knowledge_cat_16' });
  var cat16Decoded = decodeURIComponent(cat16Res.url);
  ok('cat_16 URL 含"庭"字（家庭结构）', cat16Decoded.indexOf('家庭结构') !== -1);
}

// 运行异步测试（其余同步测试在 main 中）
testCloudFunctions().then(function() {
  printSummary();
}).catch(function(err) {
  console.error('异步测试异常:', err);
  fail++;
  printSummary();
});

// ===== 8. 页面路由注册测试 =====
console.log('\n[8] 页面路由注册测试');
var appJson = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'miniprogram/app.json'), 'utf8'));
var pages = appJson.pages;
ok('app.json pages 是数组', Array.isArray(pages));

var requiredPages = [
  'pages/knowledge/index',
  'pages/knowledge/detail',
  'pages/knowledge/category',
  'pages/knowledge/list',
  'pages/knowledge/my-downloads/index'
];
requiredPages.forEach(function (p) {
  ok('路由注册: ' + p, pages.indexOf(p) !== -1);
});

// ===== 9. 页面文件完整性测试 =====
console.log('\n[9] 页面文件完整性测试');
var pageFiles = [
  'miniprogram/pages/knowledge/index.js',
  'miniprogram/pages/knowledge/index.wxml',
  'miniprogram/pages/knowledge/index.wxss',
  'miniprogram/pages/knowledge/index.json',
  'miniprogram/pages/knowledge/category.js',
  'miniprogram/pages/knowledge/category.wxml',
  'miniprogram/pages/knowledge/category.wxss',
  'miniprogram/pages/knowledge/category.json',
  'miniprogram/pages/knowledge/list.js',
  'miniprogram/pages/knowledge/list.wxml',
  'miniprogram/pages/knowledge/list.wxss',
  'miniprogram/pages/knowledge/list.json',
  'miniprogram/pages/knowledge/detail.js',
  'miniprogram/pages/knowledge/detail.wxml',
  'miniprogram/pages/knowledge/detail.wxss',
  'miniprogram/pages/knowledge/detail.json',
  'miniprogram/pages/knowledge/my-downloads/index.js',
  'miniprogram/pages/knowledge/my-downloads/index.wxml',
  'miniprogram/pages/knowledge/my-downloads/index.wxss',
  'miniprogram/pages/knowledge/my-downloads/index.json'
];
var allFilesExist = pageFiles.every(function (f) {
  return fs.existsSync(path.resolve(ROOT, f));
});
ok('20个页面文件全部存在', allFilesExist);

// 组件文件
var componentFiles = [
  'miniprogram/components/download-panel/index.js',
  'miniprogram/components/download-panel/index.wxml',
  'miniprogram/components/download-panel/index.wxss',
  'miniprogram/components/download-panel/index.json'
];
var compExist = componentFiles.every(function (f) {
  return fs.existsSync(path.resolve(ROOT, f));
});
ok('download-panel 组件4个文件全部存在', compExist);

// ===== 10. 组件注册测试 =====
console.log('\n[10] 组件注册测试');
var indexJson = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/index.json'), 'utf8'));
ok('index.json 注册了 download-panel', indexJson.usingComponents && indexJson.usingComponents['download-panel'] === '/components/download-panel/index');

var detailJson = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/detail.json'), 'utf8'));
ok('detail.json 注册了 download-panel', detailJson.usingComponents && detailJson.usingComponents['download-panel'] === '/components/download-panel/index');

var listJson = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/list.json'), 'utf8'));
ok('list.json 注册了 download-panel', listJson.usingComponents && listJson.usingComponents['download-panel'] === '/components/download-panel/index');

// ===== 11. mine 页面入口测试 =====
console.log('\n[11] mine 页面入口测试');
var mineWxml = fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/mine/index.wxml'), 'utf8');
ok('mine/index.wxml 含知识库入口', mineWxml.indexOf('onKnowledge') !== -1 && mineWxml.indexOf('避坑知识库') !== -1);

var mineJs = fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/mine/index.js'), 'utf8');
ok('mine/index.js 含 onKnowledge 方法', mineJs.indexOf('onKnowledge') !== -1);
ok('onKnowledge 跳转到 knowledge/index', mineJs.indexOf('"/pages/knowledge/index"') !== -1);

// ===== 12. 回归测试：原功能不受影响 =====
console.log('\n[12] 回归测试：原功能不受影响');

// 原 index 页面仍支持工种切换和跳转
var indexJsContent = fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/index.js'), 'utf8');
ok('index 仍保留 switchTrade 方法', indexJsContent.indexOf('switchTrade') !== -1);
ok('index 仍保留 loadTrade 方法', indexJsContent.indexOf('loadTrade') !== -1);
ok('index 仍保留 goToDetail 方法', indexJsContent.indexOf('goToDetail') !== -1);
ok('index 仍保留 onShareAppMessage', indexJsContent.indexOf('onShareAppMessage') !== -1);
ok('index 仍保留 onShareTimeline', indexJsContent.indexOf('onShareTimeline') !== -1);
ok('index 仍引用 checklist.js', indexJsContent.indexOf("require('../../data/checklist.js')") !== -1);

// 原 index.wxml 保留工种Tab和列表
var indexWxmlContent = fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/index.wxml'), 'utf8');
ok('index.wxml 保留 trade-tabs', indexWxmlContent.indexOf('trade-tabs') !== -1);
ok('index.wxml 保留 knowledge-list', indexWxmlContent.indexOf('knowledge-list') !== -1);
ok('index.wxml 保留 goToDetail 绑定', indexWxmlContent.indexOf('bindtap="goToDetail"') !== -1);
ok('index.wxml 保留 switchTrade 绑定', indexWxmlContent.indexOf('bindtap="switchTrade"') !== -1);

// 原 detail 页面兼容（source 缺省走 checklist）
var detailJsContent = fs.readFileSync(path.resolve(ROOT, 'miniprogram/pages/knowledge/detail.js'), 'utf8');
ok('detail 默认 source=checklist', detailJsContent.indexOf("options.source || 'checklist'") !== -1);
ok('detail 保留 onShareAppMessage', detailJsContent.indexOf('onShareAppMessage') !== -1);
ok('detail 保留 onShareTimeline', detailJsContent.indexOf('onShareTimeline') !== -1);

// 原首页跳转 detail 的 URL 格式仍兼容（id+trade，无 source）
ok('index goToDetail 仍用 id+trade 格式', indexJsContent.indexOf('detail?id=') !== -1 && indexJsContent.indexOf('&trade=') !== -1);

// 其他原有页面未被修改
var otherPages = ['progress/index', 'checklist/checklist', 'bookkeeping/index', 'worker/index', 'budget/index'];
var otherPagesIntact = otherPages.every(function (p) {
  return fs.existsSync(path.resolve(ROOT, 'miniprogram/pages/' + p + '.js'));
});
ok('其他原有页面文件完整', otherPagesIntact);

// ===== 13. 数据源交叉校验 =====
console.log('\n[13] 数据源交叉校验');

// checklist 24工种
var tradeCount = Object.keys(checklist).length;
ok('checklist 含24工种', tradeCount === 24, '实际' + tradeCount);

// checklist 总验收项数应为139（与knowledgeCategories cat_1 count一致）
var checklistTotal = 0;
Object.keys(checklist).forEach(function (trade) {
  checklistTotal += (checklist[trade].items || []).length;
});
ok('checklist 总验收项=139（与cat_1 count一致）', checklistTotal === 139, '实际' + checklistTotal);

// subStageDetails 子阶段数
var subCount = Object.keys(subStageDetails).length;
ok('subStageDetails 子阶段数≥35', subCount >= 35, '实际' + subCount);

// softFurnishing 物品数
var sfTotal = 0;
softFurnishing.categories.forEach(function (c) { sfTotal += (c.items || []).length; });
ok('softFurnishing 物品数=31（与cat_18 count一致）', sfTotal === 31, '实际' + sfTotal);

// ===== 15. 组件方法测试 =====
console.log('\n[15] download-panel 组件结构测试');
var compJs = fs.readFileSync(path.resolve(ROOT, 'miniprogram/components/download-panel/index.js'), 'utf8');
ok('组件含 show 方法', compJs.indexOf('show: function') !== -1);
ok('组件含 hide 方法', compJs.indexOf('hide: function') !== -1);
ok('组件含 onDownload 方法', compJs.indexOf('onDownload: function') !== -1);
ok('组件含 downloadAndOpenPdf 方法', compJs.indexOf('downloadAndOpenPdf: function') !== -1);
ok('组件调用 createDownloadUrl 云函数', compJs.indexOf("createDownloadUrl") !== -1);
ok('组件调用 recordDownload 云函数', compJs.indexOf("recordDownload") !== -1);
ok('组件使用 wx.downloadFile', compJs.indexOf('wx.downloadFile') !== -1);
ok('组件使用 wx.openDocument', compJs.indexOf('wx.openDocument') !== -1);

// ===== 结果汇总函数 =====
function printSummary() {
  console.log('\n========== 测试结果汇总 ==========');
  console.log('  通过: ' + pass);
  console.log('  失败: ' + fail);
  console.log('  总计: ' + (pass + fail));
  if (fail > 0) {
    console.log('\n  失败项:');
    failures.forEach(function (f) { console.log('    - ' + f); });
  }
  console.log('\n  结论: ' + (fail === 0 ? '✅ 全部通过，功能正常' : '❌ 存在失败项，需修复'));
  console.log('===================================\n');
  process.exit(fail === 0 ? 0 : 1);
}
