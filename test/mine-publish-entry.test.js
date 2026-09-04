/**
 * 装明白 V2.5.4「我的评论」入口 + 我的发布子 Tab 定位 前端单元测试
 * 运行方式: node test/mine-publish-entry.test.js
 *
 * 覆盖模块：
 * - miniprogram/pages/mine/index.js：onMyComment（写入跳转信号 + switchTab）、loadMyPublishStats（统计解析/未登录降级）
 * - miniprogram/components/inspiration-view/index.js：applyPendingSubTab（消费外部跳转信号，幂等）
 *
 * 测试策略：
 * - Module._load 拦截 favorite/phone-auth 为 stub（避免顶层 wx 依赖）
 * - global.Page / global.Component 捕获器 + global.getApp / global.wx mock
 * - 不触发 onShow（避免无关副作用），直接测目标方法
 */

var assert = require('assert');
var path = require('path');
var Module = require('module');

// ========== 1. 依赖 stub（favorite / phone-auth 顶层依赖 wx） ==========
var _origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request.indexOf('utils/favorite.js') > -1) {
    return {
      count: function () { return 0; },
      syncFromCloud: function () { return Promise.resolve(false); }
    };
  }
  if (request.indexOf('utils/phone-auth.js') > -1) {
    return {
      isAuthorized: function () { return false; },
      getMaskedPhone: function () { return ''; },
      onUnbind: function () {}
    };
  }
  return _origLoad.apply(this, arguments);
};

// ========== 2. global mock ==========
var _globalData = { openid: 'user_a', cloudAvailable: true };
var _storage = {};
var _switchTabCalls = [];
var _app = {
  globalData: _globalData,
  callCloudFunction: function (name, payload) {
    if (payload && payload.action === 'listMyPublished') {
      return Promise.resolve({ code: 200, data: { list: [], total: 3, unreadTotal: 2 } });
    }
    if (payload && payload.action === 'listOrphans') {
      return Promise.resolve({ code: 200, data: [] });
    }
    if (payload && payload.action === 'list') {
      return Promise.resolve({ code: 200, data: [] });
    }
    return Promise.resolve({ code: 200, data: {} });
  }
};

global.wx = {
  getStorageSync: function (k) { return _storage[k]; },
  setStorageSync: function (k, v) { _storage[k] = v; },
  removeStorageSync: function (k) { delete _storage[k]; },
  showToast: function () {},
  showModal: function () {},
  showLoading: function () {},
  hideLoading: function () {},
  navigateTo: function () {},
  navigateBack: function () {},
  switchTab: function (o) { _switchTabCalls.push(o); },
  cloud: { database: function () { return { collection: function () { return {}; } }; } }
};
global.getApp = function () { return _app; };

// ========== 3. 测试框架 ==========
var passed = 0, failed = 0;
function test(name, fn) {
  return Promise.resolve().then(function () { return fn(); }).then(function () {
    passed++;
    console.log('  ✓ ' + name);
  }).catch(function (e) {
    failed++;
    console.log('  ✗ ' + name + ' — ' + (e.message || e));
    if (e.stack) console.log('    ' + e.stack.split('\n')[1]);
  });
}

function assertEqual(actual, expected, msg) {
  assert.strictEqual(actual, expected, msg || ('期望 ' + expected + '，实际 ' + actual));
}

function assertOk(cond, msg) { assert.ok(cond, msg); }

// ========== 4. 测试用例 ==========
async function run() {
  console.log('\n========== V2.5.4 我的评论入口 + 子 Tab 定位 单元测试 ==========\n');

  // ---------- [1] mine 页：onMyComment 跳转信号 ----------
  console.log('[1] mine 页 onMyComment 跳转信号');

  var _pageHolder = null;
  global.Page = function (config) { _pageHolder = config; };

  var minePath = path.resolve(__dirname, '../miniprogram/pages/mine/index.js');
  delete require.cache[require.resolve(minePath)];
  require(minePath);
  assertOk(_pageHolder, '应捕获到 mine Page 注册对象');

  function createMinePage(data) {
    var page = Object.create(_pageHolder);
    page.data = JSON.parse(JSON.stringify(_pageHolder.data));
    page._isUnloaded = false;
    page.setData = function (patch) {
      var self = this;
      Object.keys(patch).forEach(function (k) {
        if (k.indexOf('.') > -1) {
          var parts = k.split('.');
          var cur = self.data;
          for (var i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
          cur[parts[parts.length - 1]] = patch[k];
        } else {
          self.data[k] = patch[k];
        }
      });
    };
    if (data) page.setData(data);
    return page;
  }

  await test('onMyComment 写入 Tab/子 Tab 双信号并 switchTab 到灵感广场', function () {
    _globalData.pendingSquareTab = '';
    _globalData.pendingSquareSubTab = '';
    _switchTabCalls.length = 0;
    var page = createMinePage();
    page.onMyComment();
    assertEqual(_globalData.pendingSquareTab, 'mine', '写入 pendingSquareTab=mine');
    assertEqual(_globalData.pendingSquareSubTab, 'publish', '写入 pendingSquareSubTab=publish');
    assertEqual(_switchTabCalls.length, 1, '触发 switchTab');
    assertEqual(_switchTabCalls[0].url, '/pages/square/index');
  });

  // ---------- [2] mine 页：loadMyPublishStats ----------
  console.log('\n[2] mine 页 loadMyPublishStats');

  await test('loadMyPublishStats 解析 total/unreadTotal → count/unread', async function () {
    _globalData.openid = 'user_a';
    _globalData.cloudAvailable = true;
    var page = createMinePage({ publishStats: { count: 0, unread: 0 } });
    await page.loadMyPublishStats();
    assertEqual(page.data.publishStats.count, 3, 'count = total');
    assertEqual(page.data.publishStats.unread, 2, 'unread = unreadTotal');
  });

  await test('loadMyPublishStats 未登录降级为 0', async function () {
    _globalData.openid = '';
    var page = createMinePage({ publishStats: { count: 9, unread: 9 } });
    await page.loadMyPublishStats();
    assertEqual(page.data.publishStats.count, 0);
    assertEqual(page.data.publishStats.unread, 0);
    _globalData.openid = 'user_a';
  });

  await test('loadMyPublishStats 云函数失败降级为 0', async function () {
    _globalData.openid = 'user_a';
    var origCall = _app.callCloudFunction;
    _app.callCloudFunction = function () { return Promise.resolve({ code: 500 }); };
    var page = createMinePage({ publishStats: { count: 9, unread: 9 } });
    await page.loadMyPublishStats();
    _app.callCloudFunction = origCall;
    assertEqual(page.data.publishStats.count, 0);
    assertEqual(page.data.publishStats.unread, 0);
  });

  // ---------- [3] inspiration-view：applyPendingSubTab 信号消费 ----------
  console.log('\n[3] inspiration-view applyPendingSubTab 信号消费');

  var _componentHolder = null;
  global.Component = function (config) { _componentHolder = config; };

  var compPath = path.resolve(__dirname, '../miniprogram/components/inspiration-view/index.js');
  delete require.cache[require.resolve(compPath)];
  require(compPath);
  assertOk(_componentHolder, '应捕获到 inspiration-view Component 注册对象');

  function createComp(data) {
    var comp = Object.create(_componentHolder);
    comp.data = JSON.parse(JSON.stringify(_componentHolder.data));
    // Component 的方法位于 methods 嵌套对象，合并到实例（Page 的方法则在顶层）
    Object.keys(_componentHolder.methods || {}).forEach(function (k) {
      comp[k] = _componentHolder.methods[k];
    });
    comp._isUnloaded = false;
    comp.setData = function (patch) {
      var self = this;
      Object.keys(patch).forEach(function (k) { self.data[k] = patch[k]; });
    };
    if (data) comp.setData(data);
    return comp;
  }

  await test('有信号且当前子 Tab 不同 → 切换并清空信号', function () {
    _globalData.pendingSquareSubTab = 'publish';
    var comp = createComp({ activeSubTab: 'mine' });
    comp.applyPendingSubTab();
    assertEqual(comp.data.activeSubTab, 'publish', '切换到我的发布子 Tab');
    assertEqual(_globalData.pendingSquareSubTab, '', '消费后清空信号');
  });

  await test('无信号 → 不改动子 Tab 且不抛错', function () {
    _globalData.pendingSquareSubTab = '';
    var comp = createComp({ activeSubTab: 'mine' });
    comp.applyPendingSubTab();
    assertEqual(comp.data.activeSubTab, 'mine');
    assertEqual(_globalData.pendingSquareSubTab, '');
  });

  await test('信号与当前子 Tab 相同 → 保持并清空信号（幂等）', function () {
    _globalData.pendingSquareSubTab = 'publish';
    var comp = createComp({ activeSubTab: 'publish' });
    comp.applyPendingSubTab();
    assertEqual(comp.data.activeSubTab, 'publish');
    assertEqual(_globalData.pendingSquareSubTab, '', '幂等消费后清空');
  });

  await test('onPageShow 消费外部信号（我的评论入口直达）', function () {
    _globalData.pendingSquareSubTab = 'publish';
    var comp = createComp({ activeSubTab: 'mine' });
    comp.onPageShow();
    assertEqual(comp.data.activeSubTab, 'publish', 'onPageShow 后切到我的发布子 Tab');
    assertEqual(_globalData.pendingSquareSubTab, '', '信号被消费');
  });

  // ---------- 总结 ----------
  console.log('\n========== 测试结果 ==========');
  console.log('  通过: ' + passed + ' / 失败: ' + failed);
  console.log('');
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(function (e) {
  console.error('测试运行异常:', e);
  process.exit(1);
});
