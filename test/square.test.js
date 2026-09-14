/**
 * 装明白 灵感广场 V2.0 单元测试
 * 运行方式: node test/square.test.js
 *
 * 覆盖模块：
 * - cloudfunctions/square/index.js：publishCase / getDiscoverFeed / getCaseDetail /
 *   collectCase / uncollectCase / markCaseUseful / listMyPublished / deleteCase
 *   （含 getCaseDetail 拦截已删除案例、删除同步清理 inspirations）
 * - miniprogram/pages/square/case-publish.js：_applySceneParams / onSubmit 表单校验
 *
 * 测试策略：
 * - 通过 Module._cache 注入 wx-server-sdk mock，提供内存数据库
 * - 通过 global.Page 捕获器获取页面注册对象
 * - 字段映射一致性、多字段排序、幂等性、频率限制等关键设计逐项覆盖
 */

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var Module = require('module');

// ========== 1. 注入 wx-server-sdk mock ==========

var DAY_MS = 24 * 60 * 60 * 1000;
var DAILY_PUBLISH_LIMIT = 3;

// 内存数据库：{ collectionName: [ { _id, ...data }, ... ] }
var _db = {};
var _idCounter = 0;
function nextId() { _idCounter++; return 'id_' + _idCounter; }

// 模拟 db.command 操作符
function makeCommand() {
  var cmd = {
    inc: function (n) { return { __op: 'inc', n: n }; },
    gt: function (v) { return { __op: 'gt', v: v }; },
    lt: function (v) { return { __op: 'lt', v: v }; },
    in: function (arr) { return { __op: 'in', arr: arr }; }
  };
  return cmd;
}

// 简单的 where 条件匹配
function matchWhere(item, where) {
  var keys = Object.keys(where);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var cond = where[k];
    var val = item[k];
    if (cond && typeof cond === 'object' && cond.__op) {
      if (cond.__op === 'gt' && !(val > cond.v)) return false;
      if (cond.__op === 'lt' && !(val < cond.v)) return false;
      if (cond.__op === 'in') {
        if (!Array.isArray(val)) return false;
        for (var j = 0; j < cond.arr.length; j++) {
          if (val.indexOf(cond.arr[j]) === -1) return false;
        }
      }
    } else {
      if (val !== cond) return false;
    }
  }
  return true;
}

// 深拷贝（避免 mock 返回引用导致 update 与外部修改互相污染）
function deepCopy(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// 链式 Query 对象
function createQuery(collName, where) {
  var _wh = where || {};
  var _orderBy = []; // [{field, dir}]
  var _skip = 0;
  var _limit = -1;
  var _field = null;

  function applyTo(list) {
    var filtered = list.filter(function (item) { return matchWhere(item, _wh); });
    // 多字段排序：依次按 orderBy 链排序（稳定排序靠后字段优先）
    if (_orderBy.length > 0) {
      filtered.sort(function (a, b) {
        for (var i = 0; i < _orderBy.length; i++) {
          var f = _orderBy[i].field;
          var dir = _orderBy[i].dir === 'desc' ? -1 : 1;
          var av = a[f], bv = b[f];
          if (av === undefined) av = 0;
          if (bv === undefined) bv = 0;
          if (av < bv) return -1 * dir;
          if (av > bv) return 1 * dir;
        }
        return 0;
      });
    }
    if (_skip > 0) filtered = filtered.slice(_skip);
    if (_limit >= 0) filtered = filtered.slice(0, _limit);
    if (_field) {
      filtered = filtered.map(function (item) {
        var out = {};
        var keys = Object.keys(_field);
        for (var i = 0; i < keys.length; i++) {
          if (_field[keys[i]]) out[keys[i]] = item[keys[i]];
        }
        // _id 总是返回
        out._id = item._id;
        return out;
      });
    }
    return filtered;
  }

  var query = {
    where: function (w) { _wh = Object.assign({}, _wh, w); return this; },
    orderBy: function (field, dir) {
      if (_forceOrderByError) {
        throw new Error('no index for orderBy');
      }
      _orderBy.push({ field: field, dir: dir }); return this;
    },
    skip: function (n) { _skip = n; return this; },
    limit: function (n) { _limit = n; return this; },
    field: function (proj) { _field = proj; return this; },
    get: function () {
      return Promise.resolve({ data: applyTo(_db[collName] || []).map(deepCopy) });
    },
    count: function () {
      var filtered = (_db[collName] || []).filter(function (item) { return matchWhere(item, _wh); });
      return Promise.resolve({ total: filtered.length });
    },
    remove: function () {
      var matched = (_db[collName] || []).filter(function (item) { return matchWhere(item, _wh); });
      var matchedIds = matched.map(function (x) { return x._id; });
      _db[collName] = (_db[collName] || []).filter(function (x) { return matchedIds.indexOf(x._id) === -1; });
      return Promise.resolve({ stats: { removed: matched.length } });
    },
    update: function (args) {
      var matched = (_db[collName] || []).filter(function (item) { return matchWhere(item, _wh); });
      var data = args.data || {};
      matched.forEach(function (item) {
        Object.keys(data).forEach(function (k) {
          var v = data[k];
          if (v && typeof v === 'object' && v.__op === 'inc') {
            item[k] = (item[k] || 0) + v.n;
          } else {
            item[k] = v;
          }
        });
      });
      return Promise.resolve({ stats: { updated: matched.length } });
    }
  };
  return query;
}

// 链式 Collection 对象
function createCollection(collName) {
  if (!_db[collName]) _db[collName] = [];
  return {
    doc: function (id) {
      return {
        get: function () {
          var item = (_db[collName] || []).find(function (x) { return x._id === id; });
          if (!item) return Promise.resolve({ data: null });
          return Promise.resolve({ data: deepCopy(item) });
        },
        update: function (args) {
          var item = (_db[collName] || []).find(function (x) { return x._id === id; });
          if (!item) return Promise.reject(new Error('NOT_EXIST'));
          var data = args.data || {};
          Object.keys(data).forEach(function (k) {
            var v = data[k];
            if (v && typeof v === 'object' && v.__op === 'inc') {
              item[k] = (item[k] || 0) + v.n;
            } else {
              item[k] = v;
            }
          });
          return Promise.resolve({ stats: { updated: 1 } });
        },
        remove: function () {
          var idx = (_db[collName] || []).findIndex(function (x) { return x._id === id; });
          if (idx >= 0) {
            _db[collName].splice(idx, 1);
            return Promise.resolve({ stats: { removed: 1 } });
          }
          return Promise.resolve({ stats: { removed: 0 } });
        }
      };
    },
    where: function (w) { return createQuery(collName, w); },
    add: function (args) {
      var newItem = Object.assign({ _id: nextId() }, deepCopy(args.data || {}));
      _db[collName].push(newItem);
      return Promise.resolve({ _id: newItem._id });
    },
    count: function () {
      return Promise.resolve({ total: (_db[collName] || []).length });
    },
    get: function () {
      return Promise.resolve({ data: deepCopy(_db[collName] || []) });
    }
  };
}

// 当前用户上下文
var _currentOpenid = '';
// 测试排序索引缺失回退：开启后所有 orderBy 同步抛错
var _forceOrderByError = false;

var wxServerSdkMock = {
  init: function () {},
  DYNAMIC_CURRENT_ENV: 'dynamic-current-env',
  getWXContext: function () {
    return { OPENID: _currentOpenid, APPID: 'test_appid' };
  },
  database: function () {
    return {
      collection: function (name) { return createCollection(name); },
      createCollection: function (arg) {
        // 兼容对象参数 { collectionName: 'xxx' } 和字符串参数 'xxx'
        var name = typeof arg === 'string' ? arg : (arg && arg.collectionName);
        if (name && !_db[name]) _db[name] = [];
        return Promise.resolve({});
      },
      command: makeCommand()
    };
  },
  openapi: {
    security: {
      msgSecCheck: function () { return Promise.resolve({ errCode: 0 }); },
      imgSecCheck: function () { return Promise.resolve({ errCode: 0 }); }
    }
  },
  callFunction: function () {
    return Promise.resolve({ result: { code: 0 } });
  },
  downloadFile: function () {
    return Promise.resolve({ fileContent: Buffer.from('fake-image') });
  }
};

// 通过覆盖 Module._load 注入 mock，使 require('wx-server-sdk') 返回 mock
// （直接写 require.cache 在模块未安装时无效，因 require 会先尝试 resolve 触发 MODULE_NOT_FOUND）
var _origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'wx-server-sdk') {
    return wxServerSdkMock;
  }
  return _origLoad.apply(this, arguments);
};

// 重置数据库
function resetDB() {
  _db = {};
  _idCounter = 0;
  _currentOpenid = '';
}

// ========== 2. 加载被测模块 ==========

var square = require('../cloudfunctions/square/index.js');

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

// 等待一组顺序执行
async function series(tasks) {
  for (var i = 0; i < tasks.length; i++) {
    await tasks[i]();
  }
}

// ========== 4. 测试用例 ==========

async function run() {
  console.log('\n========== 灵感广场 V2.0 单元测试 ==========\n');

  // ---------- [1] publishCase 参数校验 ----------

  console.log('[1] publishCase 参数校验');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'publishCase', photos: ['cloud://1.jpg'], space: '客厅', style: '北欧' });
    assertEqual(res.code, 401);
  });

  await test('openid=local_dev_user 视为未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'publishCase', openid: 'local_dev_user', photos: ['cloud://1.jpg'], space: '客厅', style: '北欧' });
    assertEqual(res.code, 401);
  });

  await test('缺少 photos 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'publishCase', openid: 'user_a', space: '客厅', style: '北欧' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('照片') > -1);
  });

  await test('照片超过 10 张返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var photos = [];
    for (var i = 0; i < 11; i++) photos.push('cloud://' + i + '.jpg');
    var res = await square.main({ action: 'publishCase', openid: 'user_a', photos: photos, space: '客厅', style: '北欧' });
    assertEqual(res.code, 400);
  });

  await test('缺少 space 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'publishCase', openid: 'user_a', photos: ['cloud://1.jpg'], style: '北欧' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('空间') > -1);
  });

  await test('缺少 style 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'publishCase', openid: 'user_a', photos: ['cloud://1.jpg'], space: '客厅' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('风格') > -1);
  });

  await test('userNote 超过 1000 字返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var longNote = '';
    for (var i = 0; i < 1001; i++) longNote += 'a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'], space: '客厅', style: '北欧', userNote: longNote
    });
    assertEqual(res.code, 400);
  });

  await test('非法 contentType 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'], space: '客厅', style: '北欧', contentType: 'illegal'
    });
    assertEqual(res.code, 400);
  });

  // ---------- [2] publishCase 频率限制 ----------

  console.log('\n[2] publishCase 频率限制');

  await test('每日发布 3 条上限触发 429', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var baseTime = Date.now();
    // 预置 3 条今日发布记录
    _db.square_cases = [
      { _id: 'a1', _openid: 'user_a', createTime: baseTime - 1000, status: 'published', auditStatus: 'approved' },
      { _id: 'a2', _openid: 'user_a', createTime: baseTime - 2000, status: 'published', auditStatus: 'approved' },
      { _id: 'a3', _openid: 'user_a', createTime: baseTime - 3000, status: 'published', auditStatus: 'approved' }
    ];
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'], space: '客厅', style: '北欧'
    });
    assertEqual(res.code, 429);
    assertOk(res.message.indexOf('上限') > -1);
  });

  await test('低于 3 条正常发布返回 200', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var baseTime = Date.now();
    _db.square_cases = [
      { _id: 'a1', _openid: 'user_a', createTime: baseTime - 1000, status: 'published', auditStatus: 'approved' }
    ];
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://new.jpg'], space: '客厅', style: '北欧'
    });
    assertEqual(res.code, 200);
    assertOk(res.data._id);
  });

  await test('重复图片（24h 内同一 fileID）返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      {
        _id: 'a1', _openid: 'user_a',
        createTime: Date.now() - 1000,
        photos: ['cloud://dup.jpg', 'cloud://other.jpg'],
        status: 'published', auditStatus: 'approved'
      }
    ];
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://dup.jpg'], space: '客厅', style: '北欧'
    });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('重复') > -1);
  });

  await test('成功发布写入正确字段（含 contentType→source 映射）', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg', 'cloud://2.jpg'],
      photos_thumb: ['cloud://1_thumb.jpg'],
      space: '客厅', style: '北欧', renovationType: 'rough',
      contentType: 'inspiration', isAnonymous: true,
      userNote: '测试说明', stageId: 's1', stageNameSnapshot: '水电',
      subStageId: 'sub1', subStageNameSnapshot: '水电验收'
    });
    assertEqual(res.code, 200);
    var item = _db.square_cases[0];
    assertEqual(item.source, 'inspiration');
    assertEqual(item.contentType, 'inspiration');
    assertEqual(item.space, '客厅');
    assertEqual(item.style, '北欧');
    assertEqual(item.renovationType, 'rough');
    assertEqual(item.userNote, '测试说明');
    assertEqual(item.stageId, 's1');
    assertEqual(item.stageNameSnapshot, '水电');
    assertEqual(item.subStageId, 'sub1');
    assertEqual(item.subStageNameSnapshot, '水电验收');
    assertEqual(item.isAnonymous, true);
    assertEqual(item.status, 'published');
    assertEqual(item.auditStatus, 'approved');
    assertEqual(item.viewCount, 0);
    assertEqual(item.collectCount, 0);
    assertEqual(item.usefulCount, 0);
    // photos_thumb 字段优先使用 event 传入
    assertEqual(item.photos_thumb[0], 'cloud://1_thumb.jpg');
  });

  await test('official_case contentType 映射为 official source', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'],
      space: '客厅', style: '北欧', contentType: 'official_case'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].source, 'official');
  });

  await test('real_case contentType 映射为 user source', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'],
      space: '客厅', style: '北欧', contentType: 'real_case'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].source, 'user');
  });

  await test('isAnonymous 默认为 true', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'], space: '客厅', style: '北欧'
      // 不传 isAnonymous
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].isAnonymous, true);
  });

  // ---------- [3] getDiscoverFeed 多字段排序 ----------

  console.log('\n[3] getDiscoverFeed 多字段排序');

  await test('空数据返回 isEmpty=true', async function () {
    resetDB();
    _db.square_cases = [];
    var res = await square.main({ action: 'getDiscoverFeed' });
    assertEqual(res.code, 200);
    assertEqual(res.data.isEmpty, true);
    assertEqual(res.data.total, 0);
  });

  await test('latest 排序：仅按 createTime 倒序', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', createTime: 100, isAnonymous: false },
      { _id: '2', status: 'published', auditStatus: 'approved', createTime: 300, isAnonymous: false },
      { _id: '3', status: 'published', auditStatus: 'approved', createTime: 200, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', sort: 'latest', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0]._id, '2');
    assertEqual(res.data.list[1]._id, '3');
    assertEqual(res.data.list[2]._id, '1');
  });

  await test('hot 排序：先 hotScore 再 createTime', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', hotScore: 10, createTime: 100, isAnonymous: false },
      { _id: '2', status: 'published', auditStatus: 'approved', hotScore: 30, createTime: 200, isAnonymous: false },
      { _id: '3', status: 'published', auditStatus: 'approved', hotScore: 30, createTime: 500, isAnonymous: false },
      { _id: '4', status: 'published', auditStatus: 'approved', hotScore: 20, createTime: 50, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', sort: 'hot', pageSize: 10 });
    assertEqual(res.code, 200);
    // 同 hotScore=30 的按 createTime 倒序：3 在 2 前
    assertEqual(res.data.list[0]._id, '3');
    assertEqual(res.data.list[1]._id, '2');
    assertEqual(res.data.list[2]._id, '4');
    assertEqual(res.data.list[3]._id, '1');
  });

  await test('recommend 排序：isOfficial > recommendWeight > createTime 三字段链', async function () {
    resetDB();
    _db.square_cases = [
      { _id: 'A', status: 'published', auditStatus: 'approved', isOfficial: false, recommendWeight: 5, createTime: 100, isAnonymous: false },
      { _id: 'B', status: 'published', auditStatus: 'approved', isOfficial: true, recommendWeight: 1, createTime: 50, isAnonymous: false },
      { _id: 'C', status: 'published', auditStatus: 'approved', isOfficial: true, recommendWeight: 1, createTime: 200, isAnonymous: false },
      { _id: 'D', status: 'published', auditStatus: 'approved', isOfficial: false, recommendWeight: 5, createTime: 300, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', sort: 'recommend', pageSize: 10 });
    assertEqual(res.code, 200);
    // isOfficial=true 优先（B、C）；同 isOfficial+recommendWeight 按 createTime 倒序（C>B）
    assertEqual(res.data.list[0]._id, 'C');
    assertEqual(res.data.list[1]._id, 'B');
    // isOfficial=false 时按 recommendWeight 倒序（A、D 同 5），同分按 createTime 倒序（D>A）
    assertEqual(res.data.list[2]._id, 'D');
    assertEqual(res.data.list[3]._id, 'A');
  });

  await test('默认 sort 走 recommend 分支', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', createTime: 100, isAnonymous: false, isOfficial: true, recommendWeight: 1 }
    ];
    var res = await square.main({ action: 'getDiscoverFeed' });
    assertEqual(res.code, 200);
    assertEqual(res.data.list.length, 1);
  });

  await test('排序索引缺失时回退内存排序', async function () {
    resetDB();
    _forceOrderByError = true;
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', createTime: 100, isAnonymous: false, isOfficial: false, recommendWeight: 1 },
      { _id: '2', status: 'published', auditStatus: 'approved', createTime: 300, isAnonymous: false, isOfficial: true, recommendWeight: 1 },
      { _id: '3', status: 'published', auditStatus: 'approved', createTime: 200, isAnonymous: false, isOfficial: true, recommendWeight: 2 }
    ];
    try {
      var res = await square.main({ action: 'getDiscoverFeed', sort: 'recommend', pageSize: 10 });
      assertEqual(res.code, 200);
      assertEqual(res.data.list[0]._id, '3');
      assertEqual(res.data.list[1]._id, '2');
      assertEqual(res.data.list[2]._id, '1');
    } finally {
      _forceOrderByError = false;
    }
  });

  // ---------- [4] getDiscoverFeed 筛选与匿名脱敏 ----------

  console.log('\n[4] getDiscoverFeed 筛选与匿名脱敏');

  await test('space 筛选仅返回匹配项', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', space: '客厅', createTime: 1, isAnonymous: false },
      { _id: '2', status: 'published', auditStatus: 'approved', space: '卧室', createTime: 2, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', space: '客厅', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list.length, 1);
    assertEqual(res.data.list[0]._id, '1');
  });

  await test('style + stageId 组合筛选', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', style: '北欧', stageId: 's1', createTime: 1, isAnonymous: false },
      { _id: '2', status: 'published', auditStatus: 'approved', style: '北欧', stageId: 's2', createTime: 2, isAnonymous: false },
      { _id: '3', status: 'published', auditStatus: 'approved', style: '现代', stageId: 's1', createTime: 3, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', style: '北欧', stageId: 's1', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list.length, 1);
    assertEqual(res.data.list[0]._id, '1');
  });

  await test('匿名案例脱敏 _openid（不返回）', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', _openid: 'secret_user', isAnonymous: true, createTime: 1 }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0].isAnonymous, true);
    assertEqual(res.data.list[0]._openid, undefined, '匿名案例不应返回 _openid');
  });

  await test('非匿名案例保留 _openid', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', _openid: 'public_user', isAnonymous: false, createTime: 1 }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0]._openid, 'public_user');
  });

  await test('分页 hasMore 计算', async function () {
    resetDB();
    var list = [];
    for (var i = 0; i < 5; i++) {
      list.push({ _id: 'id_' + i, status: 'published', auditStatus: 'approved', createTime: i, isAnonymous: false });
    }
    _db.square_cases = list;
    var res1 = await square.main({ action: 'getDiscoverFeed', pageNum: 1, pageSize: 2 });
    assertEqual(res1.code, 200);
    assertEqual(res1.data.list.length, 2);
    assertEqual(res1.data.hasMore, true);

    var res2 = await square.main({ action: 'getDiscoverFeed', pageNum: 3, pageSize: 2 });
    assertEqual(res2.data.list.length, 1);
    assertEqual(res2.data.hasMore, false);
  });

  await test('非 published 状态不返回', async function () {
    resetDB();
    _db.square_cases = [
      { _id: '1', status: 'published', auditStatus: 'approved', createTime: 1, isAnonymous: false },
      { _id: '2', status: 'draft', auditStatus: 'approved', createTime: 2, isAnonymous: false },
      { _id: '3', status: 'published', auditStatus: 'pending', createTime: 3, isAnonymous: false }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', pageSize: 10 });
    assertEqual(res.data.list.length, 1);
    assertEqual(res.data.list[0]._id, '1');
  });

  // ---------- [5] getCaseDetail ----------

  console.log('\n[5] getCaseDetail');

  await test('缺少 caseId 返回 400', async function () {
    resetDB();
    var res = await square.main({ action: 'getCaseDetail' });
    assertEqual(res.code, 400);
  });

  await test('案例不存在返回 404', async function () {
    resetDB();
    _db.square_cases = [];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'non_exist' });
    assertEqual(res.code, 404);
  });

  await test('匿名案例详情脱敏 _openid', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', isAnonymous: true, status: 'published', auditStatus: 'approved', viewCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 200);
    assertEqual(res.data._openid, undefined);
  });

  await test('他人查看时浏览数 +1', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', isAnonymous: false, status: 'published', auditStatus: 'approved', viewCount: 10 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 200);
    assertEqual(res.data.viewCount, 11);
    assertEqual(_db.square_cases[0].viewCount, 11);
  });

  await test('作者自己查看不计入浏览数', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', isAnonymous: false, status: 'published', auditStatus: 'approved', viewCount: 5 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'author' });
    assertEqual(res.code, 200);
    assertEqual(res.data.viewCount, 5);
  });

  await test('返回 _collected 与 _useful 状态', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', isAnonymous: false, status: 'published', auditStatus: 'approved', viewCount: 0 }
    ];
    _db.square_collects = [
      { _id: 'k1', _openid: 'visitor', caseId: 'c1' }
    ];
    _db.square_useful = [
      { _id: 'u1', _openid: 'visitor', caseId: 'c1', action: 'useful' }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 200);
    assertEqual(res.data._collected, true);
    assertEqual(res.data._useful, true);
  });

  // ---------- [6] collectCase 字段映射（核心） ----------

  console.log('\n[6] collectCase 字段映射（核心）');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'collectCase', caseId: 'c1' });
    assertEqual(res.code, 401);
  });

  await test('缺少 caseId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'collectCase', openid: 'user_a' });
    assertEqual(res.code, 400);
  });

  await test('收藏写入 inspirations 字段名对齐 inspiration 云函数', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', collectCount: 0, hotScore: 0 }
    ];
    var snap = {
      photos: ['cloud://1.jpg', 'cloud://2.jpg'],
      userNote: '我的笔记',
      stageId: 'p1',
      subStageId: 's1',
      stageNameSnapshot: '水电瓦工',
      subStageNameSnapshot: '水电验收',
      renovationType: 'rough'
    };
    var res = await square.main({
      action: 'collectCase', openid: 'user_a', caseId: 'c1', caseSnapshot: snap
    });
    assertEqual(res.code, 200);
    // 验证 inspirations 表记录
    assertEqual(_db.inspirations.length, 1);
    var ins = _db.inspirations[0];
    assertEqual(ins._openid, 'user_a');
    assertEqual(ins.images[0], 'cloud://1.jpg');
    assertEqual(ins.note, '我的笔记', '应使用 note 字段（而非 description）');
    assertEqual(ins.stage, '水电瓦工', '应使用 stage 字段（父阶段名）');
    assertEqual(ins.stage_id, 'p1', '应使用 stage_id 字段（父阶段ID）');
    assertEqual(ins.sub_stage_id, 's1', '应使用 sub_stage_id 字段（子阶段ID）');
    assertEqual(ins.stageName, '水电验收', '应使用 stageName 字段（子阶段名）');
    assertEqual(ins.renovationType, 'rough');
    assertEqual(ins.fromCase, true);
    assertEqual(ins.caseId, 'c1');
    assertEqual(ins.sourceType, 'case');
  });

  await test('收藏后案例 collectCount +1, hotScore +2', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: 'c1', collectCount: 5, hotScore: 10 }
    ];
    var res = await square.main({ action: 'collectCase', openid: 'user_a', caseId: 'c1', caseSnapshot: {} });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].collectCount, 6);
    assertEqual(_db.square_cases[0].hotScore, 12);
  });

  await test('重复收藏幂等：返回已收藏过，不再写入', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', collectCount: 1, hotScore: 2 }];
    _db.square_collects = [{ _id: 'k1', _openid: 'user_a', caseId: 'c1' }];
    var res = await square.main({ action: 'collectCase', openid: 'user_a', caseId: 'c1', caseSnapshot: {} });
    assertEqual(res.code, 200);
    assertEqual(res.data.collected, true);
    assertOk(res.data.message);
    // 不应再增加 collectCount
    assertEqual(_db.square_cases[0].collectCount, 1);
    // 不应再写入 inspirations
    assertEqual((_db.inspirations || []).length, 0);
  });

  // ---------- [7] uncollectCase ----------

  console.log('\n[7] uncollectCase');

  await test('取消收藏同步删除 collects + inspirations', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', collectCount: 3, hotScore: 5 }];
    _db.square_collects = [{ _id: 'k1', _openid: 'user_a', caseId: 'c1' }];
    _db.inspirations = [{ _id: 'i1', _openid: 'user_a', caseId: 'c1', fromCase: true }];
    var res = await square.main({ action: 'uncollectCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 1);
    assertEqual(_db.square_collects.length, 0);
    assertEqual(_db.inspirations.length, 0);
    assertEqual(_db.square_cases[0].collectCount, 2);
    assertEqual(_db.square_cases[0].hotScore, 3);
  });

  await test('未收藏过取消返回 removed=0', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', collectCount: 0, hotScore: 0 }];
    var res = await square.main({ action: 'uncollectCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 0);
  });

  // ---------- [8] markCaseUseful 幂等 ----------

  console.log('\n[8] markCaseUseful 幂等');

  await test('标记有用：usefulCount +1, hotScore +3', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', usefulCount: 0, hotScore: 0 }];
    var res = await square.main({ action: 'markCaseUseful', openid: 'user_a', caseId: 'c1', usefulAction: 'useful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, true);
    assertEqual(_db.square_cases[0].usefulCount, 1);
    assertEqual(_db.square_cases[0].hotScore, 3);
  });

  await test('重复标记有用幂等：不重复增加', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', usefulCount: 1, hotScore: 3 }];
    _db.square_useful = [{ _id: 'u1', _openid: 'user_a', caseId: 'c1', action: 'useful' }];
    var res = await square.main({ action: 'markCaseUseful', openid: 'user_a', caseId: 'c1', usefulAction: 'useful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, true);
    assertOk(res.data.message);
    assertEqual(_db.square_cases[0].usefulCount, 1);
  });

  await test('取消有用：usefulCount -1, hotScore -3', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', usefulCount: 2, hotScore: 6 }];
    _db.square_useful = [{ _id: 'u1', _openid: 'user_a', caseId: 'c1', action: 'useful' }];
    var res = await square.main({ action: 'markCaseUseful', openid: 'user_a', caseId: 'c1', usefulAction: 'unuseful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, false);
    assertEqual(res.data.removed, 1);
    assertEqual(_db.square_cases[0].usefulCount, 1);
    assertEqual(_db.square_cases[0].hotScore, 3);
  });

  await test('未标记过取消有用：removed=0 不减计数', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', usefulCount: 0, hotScore: 0 }];
    var res = await square.main({ action: 'markCaseUseful', openid: 'user_a', caseId: 'c1', usefulAction: 'unuseful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 0);
    assertEqual(_db.square_cases[0].usefulCount, 0);
  });

  // ---------- [9] listMyPublished ----------

  console.log('\n[9] listMyPublished');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'listMyPublished' });
    assertEqual(res.code, 401);
  });

  await test('返回当前用户发布的案例（仅 published）', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: '1', _openid: 'user_a', status: 'published', createTime: 100 },
      { _id: '2', _openid: 'user_a', status: 'draft', createTime: 200 },
      { _id: '3', _openid: 'user_b', status: 'published', createTime: 300 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'user_a' });
    assertEqual(res.code, 200);
    assertEqual(res.data.total, 1);
    assertEqual(res.data.list[0]._id, '1');
  });

  await test('按 createTime 倒序', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: 'old', _openid: 'user_a', status: 'published', createTime: 100 },
      { _id: 'new', _openid: 'user_a', status: 'published', createTime: 500 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'user_a' });
    assertEqual(res.data.list[0]._id, 'new');
    assertEqual(res.data.list[1]._id, 'old');
  });

  // ---------- [10] deleteCase 软删除与权限 ----------

  console.log('\n[10] deleteCase 软删除与权限');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'deleteCase', caseId: 'c1' });
    assertEqual(res.code, 401);
  });

  await test('缺少 caseId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'deleteCase', openid: 'user_a' });
    assertEqual(res.code, 400);
  });

  await test('案例不存在返回 404', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [];
    var res = await square.main({ action: 'deleteCase', openid: 'user_a', caseId: 'non_exist' });
    assertEqual(res.code, 404);
  });

  await test('作者本人删除成功：标记 deleted 并写审计字段', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'published', contentType: 'real_case' }
    ];
    var res = await square.main({ action: 'deleteCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.caseId, 'c1');
    var item = _db.square_cases[0];
    assertEqual(item.status, 'deleted');
    assertEqual(item.deletedBy, 'user_a');
    assertOk(item.deletedAt > 0, '应写入 deletedAt 审计时间');
  });

  await test('管理员删除他人案例成功', async function () {
    resetDB();
    _currentOpenid = 'oyd9W3WM_s1vmGwvgULd1qIWkw88';
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_b', status: 'published', contentType: 'real_case' }
    ];
    var res = await square.main({
      action: 'deleteCase',
      openid: 'oyd9W3WM_s1vmGwvgULd1qIWkw88',
      caseId: 'c1'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].status, 'deleted');
    assertEqual(_db.square_cases[0].deletedBy, 'oyd9W3WM_s1vmGwvgULd1qIWkw88');
  });

  await test('非作者非管理员删除他人案例返回 403', async function () {
    resetDB();
    _currentOpenid = 'user_c';
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'published', contentType: 'real_case' }
    ];
    var res = await square.main({ action: 'deleteCase', openid: 'user_c', caseId: 'c1' });
    assertEqual(res.code, 403);
    assertOk(res.message.indexOf('无权') > -1);
    // 不应被删除
    assertEqual(_db.square_cases[0].status, 'published');
  });

  await test('官方案例：非管理员删除返回 403', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    // 即使是作者本人，官方案例也只能管理员删
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'published', contentType: 'official_case' }
    ];
    var res = await square.main({ action: 'deleteCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 403);
    assertOk(res.message.indexOf('官方案例') > -1);
    assertEqual(_db.square_cases[0].status, 'published');
  });

  await test('官方案例：管理员删除成功', async function () {
    resetDB();
    _currentOpenid = 'oyd9W3WM_s1vmGwvgULd1qIWkw88';
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'published', contentType: 'official_case' }
    ];
    var res = await square.main({
      action: 'deleteCase',
      openid: 'oyd9W3WM_s1vmGwvgULd1qIWkw88',
      caseId: 'c1'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].status, 'deleted');
  });

  await test('重复删除幂等：返回 alreadyDeleted=true，不重复写审计字段', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var baseDeletedAt = 1000;
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'deleted', deletedAt: baseDeletedAt, deletedBy: 'user_a', contentType: 'real_case' }
    ];
    var res = await square.main({ action: 'deleteCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.alreadyDeleted, true);
    // deletedAt 不应被刷新
    assertEqual(_db.square_cases[0].deletedAt, baseDeletedAt);
  });

  await test('删除同步清理 inspirations 集合中引用该案例的记录', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [
      { _id: 'c1', _openid: 'user_a', status: 'published', contentType: 'real_case' }
    ];
    _db.inspirations = [
      { _id: 'i1', _openid: 'user_a', caseId: 'c1', fromCase: true },
      { _id: 'i2', _openid: 'user_b', caseId: 'c1', fromCase: true },
      { _id: 'i3', _openid: 'user_a', caseId: 'other', fromCase: true }
    ];
    var res = await square.main({ action: 'deleteCase', openid: 'user_a', caseId: 'c1' });
    assertEqual(res.code, 200);
    var remaining = (_db.inspirations || []).map(function (x) { return x._id; });
    assertEqual(remaining.length, 1);
    assertEqual(remaining[0], 'i3', '仅应清理引用 c1 的记录');
  });

  // ---------- [11] getCaseDetail 拦截已删除案例 ----------

  console.log('\n[11] getCaseDetail 拦截已删除案例');

  await test('已删除案例 getCaseDetail 返回 404', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'deleted', isAnonymous: false, viewCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 404);
    assertOk(res.message.indexOf('已删除') > -1);
    // 不应再增加浏览数
    assertEqual(_db.square_cases[0].viewCount, 0);
  });

  await test('已删除案例：作者本人 getCaseDetail 也返回 404', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'deleted', isAnonymous: false, viewCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'author' });
    assertEqual(res.code, 404);
  });

  // ---------- [12] 未知 action ----------

  console.log('\n[12] 未知 action');

  await test('未知 action 返回 400', async function () {
    resetDB();
    var res = await square.main({ action: 'unknown_action' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('未知') > -1);
  });

  // ---------- [13] 案例发布页 Page 表单校验 ----------

  console.log('\n[13] 案例发布页 _applySceneParams 与 onSubmit 校验');

  // 注入 wx / getApp / Page mock
  var _storage = {};
  var _globalData = { openid: 'login_user' };
  // getApp 必须返回稳定单例，否则测试中替换 callCloudFunction 不会生效
  var _appSingleton = {
    globalData: _globalData,
    callCloudFunction: function () { return Promise.resolve({ code: 200 }); }
  };
  global.wx = {
    showToast: function () {},
    showLoading: function () {},
    hideLoading: function () {},
    navigateBack: function () {},
    setStorageSync: function (k, v) { _storage[k] = v; },
    getStorageSync: function (k) { return _storage[k]; },
    removeStorageSync: function (k) { delete _storage[k]; },
    chooseMedia: function () {},
    previewImage: function () {},
    cloud: {
      uploadFile: function () { return Promise.resolve({ fileID: 'cloud://new.jpg' }); },
      callFunction: function (opts) {
        // 兼容 wx.cloud.callFunction 的回调与 Promise 形式
        var res = { result: { code: 200 } };
        if (opts && typeof opts.success === 'function') {
          opts.success(res);
          return;
        }
        return Promise.resolve(res);
      }
    }
  };
  global.getApp = function () { return _appSingleton; };

  // 通过 global.Page 捕获器获取页面注册对象
  var _pageHolder = null;
  global.Page = function (config) { _pageHolder = config; };

  // 清除 require 缓存确保重新加载
  var casePublishPath = path.resolve(__dirname, '../miniprogram/pages/square/case-publish.js');
  delete require.cache[require.resolve(casePublishPath)];
  require(casePublishPath);

  assertOk(_pageHolder, '应捕获到 Page 注册对象');

  function createPublishPage(options) {
    var page = Object.create(_pageHolder);
    page.data = JSON.parse(JSON.stringify(_pageHolder.data));
    // 简易 setData
    page.setData = function (patch) {
      Object.keys(patch).forEach(function (k) {
        // 支持点号路径
        if (k.indexOf('.') > -1) {
          var parts = k.split('.');
          var cur = page.data;
          for (var i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
          cur[parts[parts.length - 1]] = patch[k];
        } else {
          page.data[k] = patch[k];
        }
      });
    };
    if (options) page.onLoad(options);
    return page;
  }

  await test('_applySceneParams: from=inspiration 带 images 时设置 contentType=inspiration', function () {
    _globalData.openid = 'login_user';
    var imgs = ['cloud://ins1.jpg', 'cloud://ins2.jpg'];
    var page = createPublishPage({
      from: 'inspiration',
      images: encodeURIComponent(JSON.stringify(imgs)),
      stageId: encodeURIComponent('p1'),
      stageName: encodeURIComponent('水电'),
      subStageId: encodeURIComponent('s1'),
      subStageName: encodeURIComponent('水电验收'),
      note: encodeURIComponent('笔记内容')
    });
    assertEqual(page.data.fromSource, 'inspiration');
    assertEqual(page.data.contentType, 'inspiration');
    assertEqual(page.data.photos.length, 2);
    assertEqual(page.data.localPhotos.length, 2);
    assertEqual(page.data.stageId, 'p1');
    assertEqual(page.data.stageName, '水电');
    assertEqual(page.data.subStageId, 's1');
    assertEqual(page.data.subStageName, '水电验收');
    assertEqual(page.data.userNote, '笔记内容');
  });

  await test('_applySceneParams: from=progress 不改 contentType', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({
      from: 'progress',
      stageId: encodeURIComponent('p2'),
      stageName: encodeURIComponent('瓦工'),
      subStageId: encodeURIComponent('s2'),
      subStageName: encodeURIComponent('贴砖'),
      renovationType: encodeURIComponent('second')
    });
    assertEqual(page.data.fromSource, 'progress');
    assertEqual(page.data.contentType, 'real_case', '非 inspiration 来源不应改为 inspiration');
    assertEqual(page.data.stageId, 'p2');
    assertEqual(page.data.stageName, '瓦工');
    assertEqual(page.data.renovationType, 'second');
  });

  await test('_applySceneParams: hasInspectionRecord=1 标记 true', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({
      from: 'checklist',
      hasInspectionRecord: '1'
    });
    assertEqual(page.data.hasInspectionRecord, true);
  });

  await test('_applySceneParams: 非法 images JSON 不抛错', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({
      from: 'inspiration',
      images: encodeURIComponent('not a json')
    });
    assertEqual(page.data.photos.length, 0);
  });

  await test('_applySceneParams: 空参数不报错', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    assertEqual(page.data.fromSource, '');
  });

  await test('onLoad 未登录会提示并返回', function () {
    _globalData.openid = 'local_dev_user';
    var navigatedBack = false;
    var origBack = global.wx.navigateBack;
    global.wx.navigateBack = function () { navigatedBack = true; };
    // 同步 setTimeout 让 navigateBack 回调立即触发
    var origSetTimeout = global.setTimeout;
    global.setTimeout = function (fn) { fn(); return 0; };
    try {
      createPublishPage({});
    } finally {
      global.setTimeout = origSetTimeout;
      global.wx.navigateBack = origBack;
    }
    assertOk(navigatedBack, '未登录应触发 navigateBack');
  });

  await test('onSubmit: 无照片提示', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var origToast = global.wx.showToast;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    var page = createPublishPage({});
    page.data.localPhotos = [];
    page.data.space = '客厅';
    page.data.style = '北欧';
    page.data.renovationType = 'rough';
    page.onSubmit();
    global.wx.showToast = origToast;
    assertOk(toastMsg.indexOf('照片') > -1);
    assertEqual(page.data.submitting, false, '校验失败不应进入 submitting');
  });

  await test('onSubmit: 缺少 space 提示', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var origToast = global.wx.showToast;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    var page = createPublishPage({});
    page.data.localPhotos = ['wxfile://tmp1.jpg'];
    page.data.space = '';
    page.data.style = '北欧';
    page.data.renovationType = 'rough';
    page.onSubmit();
    global.wx.showToast = origToast;
    assertOk(toastMsg.indexOf('空间') > -1);
  });

  await test('onSubmit: 缺少 style 提示', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var origToast = global.wx.showToast;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    var page = createPublishPage({});
    page.data.localPhotos = ['wxfile://tmp1.jpg'];
    page.data.spaceList = ['客厅'];
    page.data.space = '客厅';
    page.data.style = '';
    page.data.renovationType = 'rough';
    page.onSubmit();
    global.wx.showToast = origToast;
    assertOk(toastMsg.indexOf('风格') > -1);
  });

  await test('onSubmit: 缺少 renovationType 提示', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var origToast = global.wx.showToast;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    var page = createPublishPage({});
    page.data.localPhotos = ['wxfile://tmp1.jpg'];
    page.data.spaceList = ['客厅'];
    page.data.space = '客厅';
    page.data.style = '北欧';
    page.data.renovationType = '';
    page.onSubmit();
    global.wx.showToast = origToast;
    assertOk(toastMsg.indexOf('装修类型') > -1);
  });

  await test('onSubmit: 照片超 10 张提示', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var origToast = global.wx.showToast;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    var page = createPublishPage({});
    page.data.localPhotos = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
    page.data.space = '客厅';
    page.data.style = '北欧';
    page.data.renovationType = 'rough';
    page.onSubmit();
    global.wx.showToast = origToast;
    assertOk(toastMsg.indexOf('最多') > -1);
  });

  await test('onInputNote 截断 1000 字', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    var longText = '';
    for (var i = 0; i < 1100; i++) longText += 'a';
    page.onInputNote({ detail: { value: longText } });
    assertEqual(page.data.userNote.length, 1000);
  });

  await test('onToggleAnonymous 开关生效', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.onToggleAnonymous({ detail: { value: false } });
    assertEqual(page.data.isAnonymous, false);
    page.onToggleAnonymous({ detail: { value: true } });
    assertEqual(page.data.isAnonymous, true);
  });

  await test('onToggleContentType 切换 real_case/inspiration', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.onToggleContentType({ detail: { value: true } });
    assertEqual(page.data.contentType, 'inspiration');
    page.onToggleContentType({ detail: { value: false } });
    assertEqual(page.data.contentType, 'real_case');
  });

  await test('onDeletePhoto 同步删除 localPhotos 与 photos', function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.setData({
      localPhotos: ['a.jpg', 'b.jpg', 'c.jpg'],
      photos: ['cloud://a.jpg', 'cloud://b.jpg', 'cloud://c.jpg']
    });
    page.onDeletePhoto({ currentTarget: { dataset: { index: 1 } } });
    assertEqual(page.data.localPhotos.length, 2);
    assertEqual(page.data.localPhotos[0], 'a.jpg');
    assertEqual(page.data.localPhotos[1], 'c.jpg');
    assertEqual(page.data.photos.length, 2);
  });

  await test('_uploadPhotos: 已是 cloud:// 直接复用', async function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.setData({ localPhotos: ['cloud://exist1.jpg', 'cloud://exist2.jpg'] });
    var ids = await page._uploadPhotos();
    assertEqual(ids.length, 2);
    assertEqual(ids[0], 'cloud://exist1.jpg');
    assertEqual(ids[1], 'cloud://exist2.jpg');
  });

  await test('_uploadPhotos: 本地文件上传后返回 cloudID', async function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.setData({ localPhotos: ['wxfile://tmp1.jpg'] });
    var ids = await page._uploadPhotos();
    assertEqual(ids.length, 1);
    assertEqual(ids[0], 'cloud://new.jpg');
  });

  await test('_uploadPhotos: 混合 cloud:// 与本地文件', async function () {
    _globalData.openid = 'login_user';
    var page = createPublishPage({});
    page.setData({ localPhotos: ['cloud://exist.jpg', 'wxfile://tmp1.jpg'] });
    var ids = await page._uploadPhotos();
    assertEqual(ids.length, 2);
    assertEqual(ids[0], 'cloud://exist.jpg');
    assertEqual(ids[1], 'cloud://new.jpg');
  });

  // ---------- [14] 成功发布全流程 ----------

  console.log('\n[14] 成功发布全流程（Page → 云函数）');

  await test('完整发布流程：上传 + 调用 publishCase 成功', async function () {
    resetDB();
    _currentOpenid = 'login_user';
    _globalData.openid = 'login_user';

    // 记录所有 wx.cloud.callFunction 调用（onLoad 会先发 checkAdmin 走 app.callCloudFunction）
    var capturedPayloads = [];
    var origCloudCall = global.wx.cloud.callFunction;
    global.wx.cloud.callFunction = function (opts) {
      capturedPayloads.push(opts.data);
      // 调真实 square.main 处理
      var res = square.main(opts.data);
      if (res && typeof res.then === 'function') {
        res.then(function (r) {
          if (opts && typeof opts.success === 'function') opts.success({ result: r });
        });
      } else {
        if (opts && typeof opts.success === 'function') opts.success({ result: res });
      }
    };

    // 用 finished 标志捕获 onSubmit 异步链完成
    var finished = false;
    var origToast = global.wx.showToast;
    global.wx.showToast = function () { finished = true; };

    var page = createPublishPage({});
    page.setData({
      localPhotos: ['wxfile://tmp1.jpg'],
      spaceList: ['客厅'],
      space: '客厅',
      style: '北欧',
      renovationType: 'rough',
      contentType: 'real_case',
      isAnonymous: true,
      userNote: '完整流程测试',
      stageId: 'p1',
      stageName: '水电',
      subStageId: 's1',
      subStageName: '水电验收'
    });

    page.onSubmit();

    // 等待异步链完成（_uploadPhotos → callCloudFunction → showToast）
    for (var i = 0; i < 50 && !finished; i++) {
      await new Promise(function (r) { setTimeout(r, 10); });
    }

    global.wx.showToast = origToast;
    global.wx.cloud.callFunction = origCloudCall;

    var pubPayload = null;
    for (var j = 0; j < capturedPayloads.length; j++) {
      if (capturedPayloads[j].action === 'publishCase') pubPayload = capturedPayloads[j];
    }
    assertOk(pubPayload, '应调用 publishCase');
    assertEqual(pubPayload.action, 'publishCase');
    assertEqual(pubPayload.space, '客厅');
    assertEqual(pubPayload.style, '北欧');
    assertEqual(pubPayload.stageId, 'p1');
    assertEqual(pubPayload.stageNameSnapshot, '水电');
    assertEqual(pubPayload.subStageId, 's1');
    assertEqual(pubPayload.subStageNameSnapshot, '水电验收');
    assertEqual(_db.square_cases.length, 1);
    assertEqual(_db.square_cases[0]._openid, 'login_user');
    assertEqual(page.data.submitting, false, '流程结束后 submitting 应为 false');
  });

  // ---------- [15] 灵感图"发到案例"参数语义回归 ----------
  // 回归 inspiration/detail.js onTapPublishToCase 的字段映射 BUG 修复
  // BUG 描述：原代码 stageId/subStageId 互换、stageName 误传子阶段ID别名
  console.log('\n[15] 灵感图"发到案例"参数语义回归（修复后）');

  // 加载 inspiration/detail.js（依赖 stagesData 与 wx/getApp/Page mock）
  // 重置 require 缓存确保重新加载
  var insDetailPath = path.resolve(__dirname, '../miniprogram/pages/inspiration/detail.js');

  // stagesData 是纯函数模块，需要 wx.getStorageSync（已注入）
  var _inspirationDetailHolder = null;
  var _origPage = global.Page;
  global.Page = function (config) { _inspirationDetailHolder = config; };
  delete require.cache[require.resolve(insDetailPath)];
  require(insDetailPath);
  global.Page = _origPage;

  assertOk(_inspirationDetailHolder, '应捕获到 inspiration/detail Page 注册对象');

  function createInsDetailPage() {
    var page = Object.create(_inspirationDetailHolder);
    page.data = JSON.parse(JSON.stringify(_inspirationDetailHolder.data));
    page.setData = function (patch) {
      Object.keys(patch).forEach(function (k) {
        if (k.indexOf('.') > -1) {
          var parts = k.split('.');
          var cur = page.data;
          for (var i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
          cur[parts[parts.length - 1]] = patch[k];
        } else {
          page.data[k] = patch[k];
        }
      });
    };
    return page;
  }

  function captureNavigateUrl() {
    var captured = null;
    var origNav = global.wx.navigateTo;
    global.wx.navigateTo = function (o) { captured = o.url; };
    var origToast = global.wx.showToast;
    global.wx.showToast = function () {};
    return { restore: function () { global.wx.navigateTo = origNav; global.wx.showToast = origToast; }, get: function () { return captured; } };
  }

  await test('onTapPublishToCase: stageId 应为父阶段 ID（stage_id），不是子阶段', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'rough';
    var page = createInsDetailPage();
    page.setData({ record: {
      _id: 'i1', images: ['cloud://1.jpg'],
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd',
      stageName: '水电', note: '测试'
    } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    assertOk(url.indexOf('stageId=rough_stage_2') > -1, 'stageId 应为父阶段 ID rough_stage_2，实际 url: ' + url);
    assertOk(url.indexOf('stageId=sub_sd') === -1, 'stageId 不应为子阶段 ID');
  });

  await test('onTapPublishToCase: subStageId 应为子阶段 ID（sub_stage_id）', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'rough';
    var page = createInsDetailPage();
    page.setData({ record: {
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd', stageName: '水电'
    } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    assertOk(url.indexOf('subStageId=sub_sd') > -1, 'subStageId 应为子阶段 ID sub_sd，实际 url: ' + url);
    assertOk(url.indexOf('subStageId=rough_stage_2') === -1, 'subStageId 不应为父阶段 ID');
  });

  await test('onTapPublishToCase: stageName 应为父阶段名（通过 stage_id 反查），不是子阶段ID别名', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'rough';
    var page = createInsDetailPage();
    // stage='sub_sd' 是旧字段别名（与 sub_stage_id 相同），不应被当作父阶段名
    page.setData({ record: {
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd', stage: 'sub_sd',
      stageName: '水电'
    } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    // stageName 应为 stagesData.resolveNameById('rough_stage_2') 返回的父阶段名 "水电瓦工"
    var stagesData = require('../miniprogram/data/stages.js');
    var expectedParentName = encodeURIComponent(stagesData.resolveNameById('rough_stage_2'));
    assertOk(url.indexOf('stageName=' + expectedParentName) > -1,
      'stageName 应为父阶段名 ' + expectedParentName + '，实际 url: ' + url);
    // 不应出现 stageName=sub_sd（旧 BUG 写法）
    assertOk(url.indexOf('stageName=sub_sd') === -1, 'stageName 不应为子阶段ID sub_sd');
  });

  await test('onTapPublishToCase: subStageName 应为子阶段名（record.stageName）', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'rough';
    var page = createInsDetailPage();
    page.setData({ record: {
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd', stageName: '水电'
    } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    assertOk(url.indexOf('subStageName=' + encodeURIComponent('水电')) > -1,
      'subStageName 应为子阶段名 水电，实际 url: ' + url);
  });

  await test('onTapPublishToCase: 应带 from=inspiration 与 renovationType', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'second';
    var page = createInsDetailPage();
    page.setData({ record: {
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd', stageName: '水电'
    } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    assertOk(url.indexOf('from=inspiration') > -1, '应带 from=inspiration');
    assertOk(url.indexOf('renovationType=second') > -1, '应带 renovationType=second');
  });

  await test('onTapPublishToCase: 未登录提示不跳转', function () {
    _globalData.openid = 'local_dev_user';
    var page = createInsDetailPage();
    page.setData({ record: { stage_id: 'rough_stage_2' } });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    assertEqual(cap.get(), null, '未登录不应触发 navigateTo');
  });

  await test('onTapPublishToCase: 无 record 直接返回不跳转', function () {
    _globalData.openid = 'login_user';
    var page = createInsDetailPage();
    page.setData({ record: null });
    var cap = captureNavigateUrl();
    try { page.onTapPublishToCase(); } finally { cap.restore(); }
    assertEqual(cap.get(), null);
  });

  await test('端到端：inspiration/detail → case-publish._applySceneParams 字段语义一致', function () {
    _globalData.openid = 'login_user';
    _storage.decoration_type = 'rough';
    // 第一步：inspiration/detail 生成跳转 URL
    var insPage = createInsDetailPage();
    insPage.setData({ record: {
      stage_id: 'rough_stage_2', sub_stage_id: 'sub_sd',
      stageName: '水电', note: '我的笔记',
      images: ['cloud://a.jpg', 'cloud://b.jpg']
    } });
    var cap = captureNavigateUrl();
    try { insPage.onTapPublishToCase(); } finally { cap.restore(); }
    var url = cap.get();
    assertOk(url, '应生成跳转 URL');

    // 第二步：解析 query 字符串为 options 对象（模拟 onLoad 接收）
    var queryStr = url.split('?')[1];
    var options = {};
    queryStr.split('&').forEach(function (kv) {
      var idx = kv.indexOf('=');
      var k = kv.substring(0, idx);
      var v = decodeURIComponent(kv.substring(idx + 1));
      options[k] = v;
    });

    // 第三步：用 options 创建 case-publish 页面，验证字段语义
    var pubPage = createPublishPage(options);
    assertEqual(pubPage.data.fromSource, 'inspiration');
    assertEqual(pubPage.data.contentType, 'inspiration');
    assertEqual(pubPage.data.stageId, 'rough_stage_2', 'case-publish 接收的 stageId 应为父阶段 ID');
    assertEqual(pubPage.data.subStageId, 'sub_sd', 'case-publish 接收的 subStageId 应为子阶段 ID');
    assertEqual(pubPage.data.stageName, '水电瓦工', 'case-publish 接收的 stageName 应为父阶段名');
    assertEqual(pubPage.data.subStageName, '水电', 'case-publish 接收的 subStageName 应为子阶段名');
    assertEqual(pubPage.data.userNote, '我的笔记');
    assertEqual(pubPage.data.photos.length, 2);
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
