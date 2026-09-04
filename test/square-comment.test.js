/**
 * 装明白 V2.5.1 案例评论（装友点评）单元测试
 * 运行方式: node test/square-comment.test.js
 *
 * 覆盖模块：
 * - cloudfunctions/square/index.js：addComment / getCaseComments / deleteComment / markCommentUseful
 * - miniprogram/pages/square/case-detail.js：_formatCommentTime / _decorateComments / loadComments /
 *   onToggleReplies / onTapCommentUseful / submitComment / _requireLogin
 *
 * 测试策略：
 * - 通过 Module._load 注入增强版 wx-server-sdk mock（内存数据库 + 支持 in 标量匹配 + callFunction 内容安全）
 * - 通过 global.Page 捕获器获取 case-detail 页面注册对象
 * - 覆盖两级评论、屋主标识、幂等点赞、最新/最热排序、删除与计数、内容安全、身份门槛、隐私脱敏
 * - 末尾回归原有 action（publishCase/getDiscoverFeed/getCaseDetail/collectCase/markCaseUseful），
 *   确认评论功能不影响灵感广场原有能力
 */

var assert = require('assert');
var path = require('path');
var Module = require('module');

// ========== 1. 注入增强版 wx-server-sdk mock ==========

var _db = {};
var _idCounter = 0;
function nextId() { _idCounter++; return 'id_' + _idCounter; }

// 内容安全开关：默认放行；置 false 模拟违规
var _contentSafe = true;
// 内容安全调用计数
var _contentCheckCalls = 0;

function makeCommand() {
  var cmd = {
    inc: function (n) { return { __op: 'inc', n: n }; },
    gt: function (v) { return { __op: 'gt', v: v }; },
    lt: function (v) { return { __op: 'lt', v: v }; },
    in: function (arr) { return { __op: 'in', arr: arr }; }
  };
  return cmd;
}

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
        // 支持标量值属于数组（如 parentId in [ids]）
        if (Array.isArray(val)) {
          for (var j = 0; j < cond.arr.length; j++) {
            if (val.indexOf(cond.arr[j]) === -1) return false;
          }
        } else {
          if (cond.arr.indexOf(val) === -1) return false;
        }
      }
    } else {
      if (val !== cond) return false;
    }
  }
  return true;
}

function deepCopy(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createQuery(collName, where) {
  var _wh = where || {};
  var _orderBy = [];
  var _skip = 0;
  var _limit = -1;
  var _field = null;

  function applyTo(list) {
    var filtered = list.filter(function (item) { return matchWhere(item, _wh); });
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
        out._id = item._id;
        return out;
      });
    }
    return filtered;
  }

  var query = {
    where: function (w) { _wh = Object.assign({}, _wh, w); return this; },
    orderBy: function (field, dir) { _orderBy.push({ field: field, dir: dir }); return this; },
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
            // 与真实云开发一致：inc 对不存在字段会报错
            if (item[k] === undefined) throw new Error('inc on non-existent field: ' + k);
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
              // 与真实云开发一致：inc 对不存在字段会报错
              if (item[k] === undefined) throw new Error('inc on non-existent field: ' + k);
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

var _currentOpenid = '';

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
        var name = typeof arg === 'string' ? arg : (arg && arg.collectionName);
        if (name && !_db[name]) _db[name] = [];
        return Promise.resolve({});
      },
      command: makeCommand()
    };
  },
  callFunction: function () {
    _contentCheckCalls++;
    if (_contentSafe) {
      return Promise.resolve({ result: { code: 0, msg: 'ok' } });
    }
    return Promise.resolve({ result: { code: 1, msg: '内容含违规信息' } });
  },
  openapi: {
    security: {
      msgSecCheck: function () { return Promise.resolve({ errCode: 0 }); },
      imgSecCheck: function () { return Promise.resolve({ errCode: 0 }); }
    }
  },
  downloadFile: function () {
    return Promise.resolve({ fileContent: Buffer.from('fake-image') });
  }
};

var _origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'wx-server-sdk') {
    return wxServerSdkMock;
  }
  return _origLoad.apply(this, arguments);
};

function resetDB() {
  _db = {};
  _idCounter = 0;
  _currentOpenid = '';
  _contentSafe = true;
  _contentCheckCalls = 0;
}

// ========== 2. 加载被测云函数 ==========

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

// ========== 4. 测试用例 ==========

async function run() {
  console.log('\n========== V2.5.1 案例评论单元测试 ==========\n');

  // ---------- [1] addComment 参数与权限校验 ----------

  console.log('[1] addComment 参数与权限校验');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'addComment', caseId: 'c1', content: '好看' });
    assertEqual(res.code, 401);
  });

  await test('openid=local_dev_user 视为未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'addComment', openid: 'local_dev_user', caseId: 'c1', content: '好看' });
    assertEqual(res.code, 401);
  });

  await test('缺少 caseId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'addComment', openid: 'user_a', content: '好看' });
    assertEqual(res.code, 400);
  });

  await test('空内容返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'addComment', openid: 'user_a', caseId: 'c1', content: '   ' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('不能为空') > -1);
  });

  await test('内容超过 200 字返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var longText = '';
    for (var i = 0; i < 201; i++) longText += 'a';
    var res = await square.main({ action: 'addComment', openid: 'user_a', caseId: 'c1', content: longText });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('200') > -1);
  });

  await test('案例不存在返回 404', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [];
    var res = await square.main({ action: 'addComment', openid: 'user_a', caseId: 'not_exist', content: '好看' });
    assertEqual(res.code, 404);
  });

  await test('回复的父评论不存在返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    var res = await square.main({
      action: 'addComment', openid: 'user_a', caseId: 'c1', content: '回复', parentId: 'ghost'
    });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('被回复') > -1);
  });

  await test('回复的父评论属于其他案例返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [{ _id: 'p1', caseId: 'other_case', parentId: '', content: '别的案例' }];
    var res = await square.main({
      action: 'addComment', openid: 'user_a', caseId: 'c1', content: '回复', parentId: 'p1'
    });
    assertEqual(res.code, 400);
  });

  await test('三层嵌套（回复的回复）拒绝', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [{ _id: 'p1', caseId: 'c1', parentId: '', content: '一级' }];
    _db.square_comments.push({ _id: 'p2', caseId: 'c1', parentId: 'p1', content: '回复' });
    var res = await square.main({
      action: 'addComment', openid: 'user_a', caseId: 'c1', content: '三层', parentId: 'p2'
    });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('嵌套') > -1);
  });

  await test('内容违规返回 400（内容安全拦截）', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _contentSafe = false;
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.users = [{ _id: 'u1', _openid: 'user_a', nickName: '小明', avatarUrl: 'cloud://a.png' }];
    var res = await square.main({ action: 'addComment', openid: 'user_a', caseId: 'c1', content: '违规词' });
    assertEqual(res.code, 400);
    assertOk(_contentCheckCalls > 0, '应调用内容安全检测');
  });

  await test('未设置昵称/头像时返回 400 并提示设置身份', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.users = [];
    var res = await square.main({ action: 'addComment', openid: 'user_a', caseId: 'c1', content: '好看' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('昵称') > -1 || res.message.indexOf('身份') > -1);
  });

  // ---------- [2] addComment 成功发布 ----------

  console.log('\n[2] addComment 成功发布');

  await test('成功发布一级评论：字段完整 + commentCount+1 + 隐私脱敏', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 3 }];
    _db.users = [{ _id: 'u1', _openid: 'user_a', nickName: '小明', avatarUrl: 'cloud://a.png' }];
    var before = Date.now();
    var res = await square.main({
      action: 'addComment', openid: 'user_a', caseId: 'c1', content: '这个厨房太赞了！'
    });
    assertEqual(res.code, 200);
    var d = res.data;
    assertEqual(d.caseId, 'c1');
    assertEqual(d.parentId, '');
    assertEqual(d.nickname, '小明');
    assertEqual(d.avatarUrl, 'cloud://a.png');
    assertEqual(d.content, '这个厨房太赞了！');
    assertEqual(d.likeCount, 0);
    assertEqual(d.status, 'published');
    assertOk(d.createTime >= before);
    assertEqual(d.isOwner, false, '他人评论 isOwner=false');
    assertEqual(d.isMine, true, '本人评论 isMine=true');
    assertEqual(d._openid, undefined, '不应向客户端返回 _openid');
    // 写入库中的记录保留 _openid
    var saved = _db.square_comments.find(function (c) { return c._id === d._id; });
    assertEqual(saved._openid, 'user_a', '库内记录保留 _openid 用于权限判断');
    // commentCount 冗余计数 +1
    assertEqual(_db.square_cases[0].commentCount, 4);
  });

  await test('作者本人评论 isOwner=true', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 0 }];
    _db.users = [{ _id: 'u1', _openid: 'author', nickName: '屋主', avatarUrl: '' }];
    var res = await square.main({ action: 'addComment', openid: 'author', caseId: 'c1', content: '这是我家' });
    assertEqual(res.code, 200);
    assertEqual(res.data.isOwner, true, '作者本人评论应标记 isOwner=true');
  });

  await test('成功发布回复：parentId 正确 + commentCount+1', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 1 }];
    _db.users = [{ _id: 'u1', _openid: 'user_b', nickName: '小李', avatarUrl: '' }];
    _db.square_comments = [{ _id: 'p1', caseId: 'c1', parentId: '', content: '一级评论' }];
    var res = await square.main({
      action: 'addComment', openid: 'user_b', caseId: 'c1', content: '同问', parentId: 'p1', replyToNickname: '小明'
    });
    assertEqual(res.code, 200);
    assertEqual(res.data.parentId, 'p1');
    assertEqual(res.data.replyToNickname, '小明');
    assertEqual(_db.square_cases[0].commentCount, 2);
  });

  // ---------- [3] getCaseComments 基础 ----------

  console.log('\n[3] getCaseComments 基础');

  await test('缺少 caseId 返回 400', async function () {
    resetDB();
    var res = await square.main({ action: 'getCaseComments' });
    assertEqual(res.code, 400);
  });

  await test('无评论返回空列表', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 200);
    assertEqual(res.data.list.length, 0);
    assertEqual(res.data.total, 0);
    assertEqual(res.data.hasMore, false);
  });

  await test('分页：total/hasMore/pageNum/pageSize 正确', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [];
    for (var i = 1; i <= 5; i++) {
      _db.square_comments.push({
        _id: 't' + i, caseId: 'c1', parentId: '', _openid: 'u' + i,
        content: '评论' + i, createTime: i * 1000, likeCount: 0
      });
    }
    var res1 = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'visitor', pageNum: 1, pageSize: 2 });
    assertEqual(res1.code, 200);
    assertEqual(res1.data.total, 5);
    assertEqual(res1.data.pageNum, 1);
    assertEqual(res1.data.pageSize, 2);
    assertEqual(res1.data.list.length, 2);
    assertEqual(res1.data.hasMore, true);
    var res3 = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'visitor', pageNum: 3, pageSize: 2 });
    assertEqual(res3.data.list.length, 1);
    assertEqual(res3.data.hasMore, false);
  });

  // ---------- [4] getCaseComments 排序 ----------

  console.log('\n[4] getCaseComments 排序');

  await test('latest 排序：按 createTime 倒序', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 100, likeCount: 0 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 300, likeCount: 0 },
      { _id: 'c', caseId: 'c1', parentId: '', createTime: 200, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', sort: 'latest', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0]._id, 'b');
    assertEqual(res.data.list[1]._id, 'c');
    assertEqual(res.data.list[2]._id, 'a');
  });

  await test('hot 排序：先 likeCount 降序，同分按 createTime 降序', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 100, likeCount: 5 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 300, likeCount: 20 },
      { _id: 'c', caseId: 'c1', parentId: '', createTime: 200, likeCount: 20 },
      { _id: 'd', caseId: 'c1', parentId: '', createTime: 50, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', sort: 'hot', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0]._id, 'b', '同 likeCount 时较新的在前');
    assertEqual(res.data.list[1]._id, 'c');
    assertEqual(res.data.list[2]._id, 'a');
    assertEqual(res.data.list[3]._id, 'd');
  });

  await test('默认 sort 走 latest', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 100, likeCount: 99 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 200, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0]._id, 'b', '未指定 sort 应默认最新在前');
  });

  // ---------- [5] getCaseComments 回复分组 ----------

  console.log('\n[5] getCaseComments 回复分组');

  await test('回复按 createTime 升序挂到一级评论 replies', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'p1', caseId: 'c1', parentId: '', createTime: 100, likeCount: 0 },
      { _id: 'p2', caseId: 'c1', parentId: '', createTime: 200, likeCount: 0 },
      { _id: 'r1', caseId: 'c1', parentId: 'p1', createTime: 150, likeCount: 0 },
      { _id: 'r2', caseId: 'c1', parentId: 'p1', createTime: 110, likeCount: 0 },
      { _id: 'r3', caseId: 'c1', parentId: 'p2', createTime: 210, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', pageSize: 10 });
    assertEqual(res.code, 200);
    var p1 = res.data.list.find(function (c) { return c._id === 'p1'; });
    var p2 = res.data.list.find(function (c) { return c._id === 'p2'; });
    assertEqual(p1.replies.length, 2, 'p1 应有 2 条回复');
    assertEqual(p1.replies[0]._id, 'r2', '回复按 createTime 升序');
    assertEqual(p1.replies[1]._id, 'r1');
    assertEqual(p2.replies.length, 1);
  });

  // ---------- [6] getCaseComments 标记与隐私 ----------

  console.log('\n[6] getCaseComments 屋主/我的/已点赞 标记与隐私');

  await test('屋主标识：作者评论 isOwner=true，他人 false；不泄露 _openid', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'o', caseId: 'c1', parentId: '', _openid: 'author', createTime: 1, likeCount: 0 },
      { _id: 'v', caseId: 'c1', parentId: '', _openid: 'user_b', createTime: 2, likeCount: 0 },
      { _id: 'x', caseId: 'c1', parentId: '', _openid: 'someone', createTime: 3, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'user_b', pageSize: 10 });
    var list = res.data.list;
    var o = list.find(function (c) { return c._id === 'o'; });
    var v = list.find(function (c) { return c._id === 'v'; });
    var x = list.find(function (c) { return c._id === 'x'; });
    assertEqual(o.isOwner, true, '作者评论 isOwner=true');
    assertEqual(v.isOwner, false);
    assertEqual(x.isOwner, false);
    assertEqual(v.isMine, true, '本人评论 isMine=true');
    assertEqual(o.isMine, false);
    list.forEach(function (c) {
      assertEqual(c._openid, undefined, '不应泄露 _openid');
    });
  });

  await test('回复同样带屋主标识且脱敏 _openid', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'p1', caseId: 'c1', parentId: '', _openid: 'user_b', createTime: 1, likeCount: 0 },
      { _id: 'r1', caseId: 'c1', parentId: 'p1', _openid: 'author', createTime: 2, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'user_b', pageSize: 10 });
    var p1 = res.data.list.find(function (c) { return c._id === 'p1'; });
    assertEqual(p1.replies.length, 1);
    assertEqual(p1.replies[0].isOwner, true, '作者回复应标记屋主');
    assertEqual(p1.replies[0]._openid, undefined);
  });

  await test('已点赞 _liked=true（square_comment_useful 有记录）', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 1, likeCount: 0 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 2, likeCount: 0 }
    ];
    _db.square_comment_useful = [{ _id: 'u1', _openid: 'user_b', commentId: 'a' }];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'user_b', pageSize: 10 });
    var list = res.data.list;
    assertEqual(list.find(function (c) { return c._id === 'a'; })._liked, true);
    assertEqual(list.find(function (c) { return c._id === 'b'; })._liked, false);
  });

  await test('匿名案例仍正确标记屋主（仅布尔，不泄露 openid）', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', isAnonymous: true }];
    _db.square_comments = [
      { _id: 'o', caseId: 'c1', parentId: '', _openid: 'author', createTime: 1, likeCount: 0 }
    ];
    var res = await square.main({ action: 'getCaseComments', caseId: 'c1', openid: 'user_b', pageSize: 10 });
    assertEqual(res.data.list[0].isOwner, true, '匿名案例作者评论仍标记屋主');
    assertEqual(res.data.list[0]._openid, undefined);
  });

  // ---------- [7] deleteComment ----------

  console.log('\n[7] deleteComment');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'deleteComment', commentId: 'a' });
    assertEqual(res.code, 401);
  });

  await test('缺少 commentId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'deleteComment', openid: 'user_a' });
    assertEqual(res.code, 400);
  });

  await test('评论不存在返回 404', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_comments = [];
    var res = await square.main({ action: 'deleteComment', openid: 'user_a', commentId: 'ghost' });
    assertEqual(res.code, 404);
  });

  await test('删除他人评论返回 403', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 1 }];
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', _openid: 'user_a', createTime: 1 }];
    var res = await square.main({ action: 'deleteComment', openid: 'user_b', commentId: 'a' });
    assertEqual(res.code, 403);
    assertOk(res.message.indexOf('无权限') > -1);
  });

  await test('作者本人删除一级评论：连带删除回复 + commentCount 扣减', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 5 }];
    _db.square_comments = [
      { _id: 'p1', caseId: 'c1', parentId: '', _openid: 'user_a', createTime: 1 },
      { _id: 'r1', caseId: 'c1', parentId: 'p1', _openid: 'user_b', createTime: 2 },
      { _id: 'r2', caseId: 'c1', parentId: 'p1', _openid: 'user_c', createTime: 3 },
      { _id: 'other', caseId: 'c1', parentId: '', _openid: 'user_b', createTime: 4 }
    ];
    var res = await square.main({ action: 'deleteComment', openid: 'user_a', commentId: 'p1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 3, '删除 1 条一级 + 2 条回复');
    // 剩余 only other
    assertEqual(_db.square_comments.length, 1);
    assertEqual(_db.square_comments[0]._id, 'other');
    assertEqual(_db.square_cases[0].commentCount, 2, 'commentCount 5 - 3 = 2');
  });

  await test('作者本人删除回复：只删该条 + commentCount-1', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 2 }];
    _db.square_comments = [
      { _id: 'p1', caseId: 'c1', parentId: '', _openid: 'user_a', createTime: 1 },
      { _id: 'r1', caseId: 'c1', parentId: 'p1', _openid: 'user_b', createTime: 2 }
    ];
    var res = await square.main({ action: 'deleteComment', openid: 'user_b', commentId: 'r1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 1);
    assertEqual(_db.square_comments.length, 1);
    assertEqual(_db.square_cases[0].commentCount, 1);
  });

  await test('管理员可删除他人评论', async function () {
    resetDB();
    _currentOpenid = 'oyd9W3WM_s1vmGwvgULd1qIWkw88'; // 管理员白名单
    _db.square_cases = [{ _id: 'c1', _openid: 'author', commentCount: 1 }];
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', _openid: 'user_a', createTime: 1 }];
    var res = await square.main({
      action: 'deleteComment', openid: 'oyd9W3WM_s1vmGwvgULd1qIWkw88', commentId: 'a'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_comments.length, 0);
  });

  // ---------- [8] markCommentUseful 点赞幂等 ----------

  console.log('\n[8] markCommentUseful 点赞幂等');

  await test('未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'markCommentUseful', commentId: 'a' });
    assertEqual(res.code, 401);
  });

  await test('缺少 commentId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'markCommentUseful', openid: 'user_a' });
    assertEqual(res.code, 400);
  });

  await test('点赞：likeCount+1 并写入点赞记录', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', likeCount: 0 }];
    var res = await square.main({ action: 'markCommentUseful', openid: 'user_a', commentId: 'a', usefulAction: 'useful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, true);
    assertEqual(_db.square_comments[0].likeCount, 1);
    assertEqual(_db.square_comment_useful.length, 1);
    assertEqual(_db.square_comment_useful[0].commentId, 'a');
    assertEqual(_db.square_comment_useful[0]._openid, 'user_a');
  });

  await test('重复点赞幂等：likeCount 不再增加', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', likeCount: 1 }];
    _db.square_comment_useful = [{ _id: 'u1', _openid: 'user_a', commentId: 'a' }];
    var res = await square.main({ action: 'markCommentUseful', openid: 'user_a', commentId: 'a', usefulAction: 'useful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, true);
    assertOk(res.data.message);
    assertEqual(_db.square_comments[0].likeCount, 1, '重复点赞不应再 +1');
    assertEqual(_db.square_comment_useful.length, 1, '不应重复写入点赞记录');
  });

  await test('取消点赞：likeCount-1 并删除点赞记录', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', likeCount: 3 }];
    _db.square_comment_useful = [{ _id: 'u1', _openid: 'user_a', commentId: 'a' }];
    var res = await square.main({ action: 'markCommentUseful', openid: 'user_a', commentId: 'a', usefulAction: 'unuseful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.useful, false);
    assertEqual(res.data.removed, 1);
    assertEqual(_db.square_comments[0].likeCount, 2);
    assertEqual(_db.square_comment_useful.length, 0);
  });

  await test('未点赞取消：removed=0 且 likeCount 不变', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_comments = [{ _id: 'a', caseId: 'c1', parentId: '', likeCount: 1 }];
    var res = await square.main({ action: 'markCommentUseful', openid: 'user_a', commentId: 'a', usefulAction: 'unuseful' });
    assertEqual(res.code, 200);
    assertEqual(res.data.removed, 0);
    assertEqual(_db.square_comments[0].likeCount, 1);
  });

  // ---------- [9] 前端 case-detail.js 评论逻辑 ----------

  console.log('\n[9] 前端 case-detail.js 评论逻辑');

  var _storage = {};
  var _globalData = { openid: 'login_user' };
  var _appSingleton = {
    globalData: _globalData,
    callCloudFunction: function () { return Promise.resolve({ code: 200, data: {} }); }
  };
  global.wx = {
    showToast: function () {},
    showLoading: function () {},
    hideLoading: function () {},
    showModal: function () {},
    navigateBack: function () {},
    switchTab: function () {},
    setStorageSync: function (k, v) { _storage[k] = v; },
    getStorageSync: function (k) { return _storage[k]; },
    removeStorageSync: function (k) { delete _storage[k]; }
  };
  global.getApp = function () { return _appSingleton; };

  var _pageHolder = null;
  global.Page = function (config) { _pageHolder = config; };

  var caseDetailPath = path.resolve(__dirname, '../miniprogram/pages/square/case-detail.js');
  delete require.cache[require.resolve(caseDetailPath)];
  require(caseDetailPath);

  assertOk(_pageHolder, '应捕获到 case-detail Page 注册对象');

  function createDetailPage(data) {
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

  await test('_formatCommentTime：今天/昨天/更早/空', function () {
    var page = createDetailPage({ id: 'c1' });
    var now = Date.now();
    assertEqual(page._formatCommentTime(now).indexOf('今天'), 0);
    assertEqual(page._formatCommentTime(now - 24 * 60 * 60 * 1000).indexOf('昨天'), 0);
    var old = new Date(2020, 0, 5, 9, 30).getTime();
    assertEqual(page._formatCommentTime(old), '1-05 09:30');
    assertEqual(page._formatCommentTime(0), '');
    assertEqual(page._formatCommentTime(null), '');
  });

  await test('_decorateComments：回复截断前 3 条 + repliesExpanded=false + 时间文本', function () {
    var page = createDetailPage({ id: 'c1' });
    var list = [{
      _id: 'p1', createTime: Date.now(),
      replies: [
        { _id: 'r1', createTime: Date.now() },
        { _id: 'r2', createTime: Date.now() },
        { _id: 'r3', createTime: Date.now() },
        { _id: 'r4', createTime: Date.now() }
      ]
    }];
    page._decorateComments(list);
    var item = list[0];
    assertEqual(item.repliesPreview.length, 3, '预览截断为 3 条');
    assertEqual(item.repliesPreview[0]._id, 'r1');
    assertEqual(item.repliesExpanded, false);
    assertOk(item.createTimeText && item.createTimeText.length > 0);
    assertOk(item.replies[0].createTimeText && item.replies[0].createTimeText.length > 0);
  });

  await test('_decorateComments：无 replies 时安全兜底', function () {
    var page = createDetailPage({ id: 'c1' });
    var list = [{ _id: 'p1', createTime: Date.now() }];
    page._decorateComments(list);
    assertEqual(list[0].replies.length, 0);
    assertEqual(list[0].repliesPreview.length, 0);
  });

  await test('onToggleReplies：repliesExpanded 切换', function () {
    var page = createDetailPage({ id: 'c1' });
    page.setData({ comments: [{ _id: 'p1', repliesExpanded: false, replies: [] }] });
    page.onToggleReplies({ currentTarget: { dataset: { id: 'p1' } } });
    assertEqual(page.data.comments[0].repliesExpanded, true);
    page.onToggleReplies({ currentTarget: { dataset: { id: 'p1' } } });
    assertEqual(page.data.comments[0].repliesExpanded, false);
  });

  await test('onTapCommentUseful：点赞乐观更新 _liked/likeCount', async function () {
    _globalData.openid = 'login_user';
    var page = createDetailPage({ id: 'c1' });
    page.setData({ comments: [{ _id: 'a', _liked: false, likeCount: 0, replies: [] }] });
    var captured = null;
    var origCall = _appSingleton.callCloudFunction;
    _appSingleton.callCloudFunction = function (name, payload) {
      captured = payload;
      return Promise.resolve({ code: 200 });
    };
    await page.onTapCommentUseful({ currentTarget: { dataset: { id: 'a', reply: '0' } } });
    _appSingleton.callCloudFunction = origCall;
    assertEqual(captured.action, 'markCommentUseful');
    assertEqual(captured.commentId, 'a');
    assertEqual(captured.usefulAction, 'useful');
    assertEqual(page.data.comments[0]._liked, true);
    assertEqual(page.data.comments[0].likeCount, 1);
  });

  await test('onTapCommentUseful：取消点赞乐观更新', async function () {
    _globalData.openid = 'login_user';
    var page = createDetailPage({ id: 'c1' });
    page.setData({ comments: [{ _id: 'a', _liked: true, likeCount: 3, replies: [] }] });
    var captured = null;
    var origCall = _appSingleton.callCloudFunction;
    _appSingleton.callCloudFunction = function (name, payload) {
      captured = payload;
      return Promise.resolve({ code: 200 });
    };
    await page.onTapCommentUseful({ currentTarget: { dataset: { id: 'a', reply: '0' } } });
    _appSingleton.callCloudFunction = origCall;
    assertEqual(captured.usefulAction, 'unuseful');
    assertEqual(page.data.comments[0]._liked, false);
    assertEqual(page.data.comments[0].likeCount, 2);
  });

  await test('submitComment：空内容提示且不调用云函数', function () {
    _globalData.openid = 'login_user';
    var toastMsg = '';
    var called = false;
    var origToast = global.wx.showToast;
    var origCall = _appSingleton.callCloudFunction;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    _appSingleton.callCloudFunction = function () { called = true; return Promise.resolve({}); };
    var page = createDetailPage({ id: 'c1' });
    page.setData({ commentInput: '   ' });
    page.submitComment();
    global.wx.showToast = origToast;
    _appSingleton.callCloudFunction = origCall;
    assertOk(toastMsg.indexOf('不能为空') > -1);
    assertEqual(called, false, '空内容不应调用云函数');
  });

  await test('submitComment：未登录被拦截', function () {
    _globalData.openid = 'local_dev_user';
    var toastMsg = '';
    var called = false;
    var origToast = global.wx.showToast;
    var origCall = _appSingleton.callCloudFunction;
    global.wx.showToast = function (o) { toastMsg = o.title; };
    _appSingleton.callCloudFunction = function () { called = true; return Promise.resolve({}); };
    var page = createDetailPage({ id: 'c1' });
    page.setData({ commentInput: '好看' });
    page.submitComment();
    global.wx.showToast = origToast;
    _appSingleton.callCloudFunction = origCall;
    assertOk(toastMsg.indexOf('登录') > -1);
    assertEqual(called, false);
    _globalData.openid = 'login_user';
  });

  await test('submitComment：成功提交后清空输入/重置回复态/切回最新', async function () {
    _globalData.openid = 'login_user';
    var page = createDetailPage({ id: 'c1' });
    page.setData({
      commentInput: '好看',
      replyTarget: { id: 'p1', nickname: '小明' },
      commentSort: 'hot',
      caseData: { commentCount: 3 }
    });
    var origCall = _appSingleton.callCloudFunction;
    _appSingleton.callCloudFunction = function (name, payload) {
      if (payload.action === 'getCaseComments') {
        return Promise.resolve({ code: 200, data: { list: [], total: 0, hasMore: false } });
      }
      return Promise.resolve({ code: 200, data: {} });
    };
    await page.submitComment();
    _appSingleton.callCloudFunction = origCall;
    assertEqual(page.data.commentInput, '');
    assertEqual(page.data.replyTarget, null);
    assertEqual(page.data.commentSort, 'latest');
    assertEqual(page.data.caseData.commentCount, 4, '提交成功后本地评论数 +1');
  });

  await test('loadComments：分页重置与合并、hasMore 应用', async function () {
    _globalData.openid = 'login_user';
    var page = createDetailPage({ id: 'c1' });
    page.setData({ comments: [], commentPage: 1 });
    var captured = null;
    var origCall = _appSingleton.callCloudFunction;
    _appSingleton.callCloudFunction = function (name, payload) {
      captured = payload;
      return Promise.resolve({
        code: 200,
        data: {
          list: [
            { _id: 'a', createTime: Date.now(), replies: [{ _id: 'r1', createTime: Date.now() }] }
          ],
          total: 12,
          hasMore: true
        }
      });
    };
    await page.loadComments(true);
    _appSingleton.callCloudFunction = origCall;
    assertEqual(captured.action, 'getCaseComments');
    assertEqual(captured.caseId, 'c1');
    assertEqual(captured.pageNum, 1);
    assertEqual(captured.sort, 'latest');
    assertEqual(page.data.comments.length, 1);
    assertEqual(page.data.commentTotal, 12);
    assertEqual(page.data.commentHasMore, true);
    assertEqual(page.data.comments[0].repliesPreview.length, 1, '加载后应应用 _decorateComments');
  });

  // ---------- [10] 回归：评论不影响原有功能 ----------

  console.log('\n[10] 回归：原有灵感广场功能不受影响');

  await test('publishCase 仍正常发布', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _contentSafe = true;
    var res = await square.main({
      action: 'publishCase', openid: 'user_a',
      photos: ['cloud://1.jpg'], space: '客厅', style: '北欧',
      userNote: '回归测试'
    });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases.length, 1);
    assertEqual(_db.square_cases[0].commentCount, 0, '新案例 commentCount 初始为 0');
  });

  await test('getDiscoverFeed 列表返回 commentCount 字段', async function () {
    resetDB();
    _db.square_cases = [
      { _id: 'c1', status: 'published', auditStatus: 'approved', createTime: 1, isAnonymous: false, commentCount: 7 }
    ];
    var res = await square.main({ action: 'getDiscoverFeed', pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0].commentCount, 7);
  });

  await test('getCaseDetail 仍正常返回', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', isAnonymous: false, status: 'published', auditStatus: 'approved', viewCount: 0, commentCount: 2 }
    ];
    var res = await square.main({ action: 'getCaseDetail', caseId: 'c1', openid: 'visitor' });
    assertEqual(res.code, 200);
    assertEqual(res.data.commentCount, 2);
  });

  await test('collectCase 仍正常收藏', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', collectCount: 0, hotScore: 0 }];
    var res = await square.main({ action: 'collectCase', openid: 'user_a', caseId: 'c1', caseSnapshot: {} });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].collectCount, 1);
  });

  await test('markCaseUseful 仍正常', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    _db.square_cases = [{ _id: 'c1', usefulCount: 0, hotScore: 0 }];
    var res = await square.main({ action: 'markCaseUseful', openid: 'user_a', caseId: 'c1', usefulAction: 'useful' });
    assertEqual(res.code, 200);
    assertEqual(_db.square_cases[0].usefulCount, 1);
  });

  await test('未知 action 仍返回 400', async function () {
    resetDB();
    var res = await square.main({ action: 'not_exist_action' });
    assertEqual(res.code, 400);
    assertOk(res.message.indexOf('未知') > -1);
  });

  // ---------- [11] fixCaseCommentCounts 一次性数据修复 ----------

  console.log('\n[11] fixCaseCommentCounts 数据修复');

  await test('非管理员返回 403', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'fixCaseCommentCounts', openid: 'user_a' });
    assertEqual(res.code, 403);
  });

  await test('管理员触发：按实际评论数回写 commentCount', async function () {
    resetDB();
    _currentOpenid = 'oyd9W3WM_s1vmGwvgULd1qIWkw88'; // 管理员
    _db.square_cases = [
      { _id: 'c1', commentCount: 0 },
      { _id: 'c2', commentCount: 5 },  // 已正确，不回写
      { _id: 'c3' }                    // 缺字段（历史数据）
    ];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 1 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 2 },
      { _id: 'r', caseId: 'c1', parentId: 'a', createTime: 3 },
      { _id: 'c2-1', caseId: 'c2', parentId: '', createTime: 10 },
      { _id: 'c2-2', caseId: 'c2', parentId: '', createTime: 11 },
      { _id: 'c2-3', caseId: 'c2', parentId: '', createTime: 12 },
      { _id: 'c2-4', caseId: 'c2', parentId: '', createTime: 13 },
      { _id: 'c2-5', caseId: 'c2', parentId: '', createTime: 14 },
      { _id: 'x', caseId: 'c3', parentId: '', createTime: 4 }
    ];
    var res = await square.main({
      action: 'fixCaseCommentCounts', openid: 'oyd9W3WM_s1vmGwvgULd1qIWkw88'
    });
    assertEqual(res.code, 200);
    assertEqual(res.data.total, 3);
    assertEqual(res.data.fixed, 2, 'c1 从 0 补到 3、c3 从缺字段补到 1，共修复 2 条');
    assertEqual(_db.square_cases.find(function (c) { return c._id === 'c1'; }).commentCount, 3, 'c1 应统计到 3 条（一级2+回复1）');
    assertEqual(_db.square_cases.find(function (c) { return c._id === 'c2'; }).commentCount, 5, 'c2 已正确不回写');
    assertEqual(_db.square_cases.find(function (c) { return c._id === 'c3'; }).commentCount, 1, 'c3 缺字段应补齐为 1');
  });

  await test('addComment 对缺 commentCount 字段的案例也能正确计数（inc 失败兜底）', async function () {
    resetDB();
    _currentOpenid = 'user_b';
    // 历史案例：无 commentCount 字段（模拟 inc 失败触发兜底）
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    _db.users = [{ _id: 'u1', _openid: 'user_b', nickName: '小李', avatarUrl: '' }];
    _db.square_comments = [
      { _id: 'old1', caseId: 'c1', parentId: '', createTime: 1 },
      { _id: 'old2', caseId: 'c1', parentId: '', createTime: 2 }
    ];
    var res = await square.main({
      action: 'addComment', openid: 'user_b', caseId: 'c1', content: '新评论'
    });
    assertEqual(res.code, 200);
    // addComment 后 commentCount 应按实际统计补齐（2 旧 + 1 新 = 3）
    assertEqual(_db.square_cases[0].commentCount, 3, '缺字段案例新增评论后 commentCount 应为 3');
  });

  // ---------- [12] V2.5.2 我的发布未读机制 ----------
  console.log('\n[12] V2.5.2 我的发布未读机制');

  // --- listMyPublished unreadCount ---
  await test('listMyPublished 未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'listMyPublished' });
    assertEqual(res.code, 401);
  });

  await test('listMyPublished 无发布返回空 + isEmpty', async function () {
    resetDB();
    _currentOpenid = 'user_a';
    var res = await square.main({ action: 'listMyPublished', openid: 'user_a' });
    assertEqual(res.code, 200);
    assertEqual(res.data.list.length, 0);
    assertEqual(res.data.total, 0);
    assertEqual(res.data.isEmpty, true);
  });

  await test('listMyPublished 无评论时 unreadCount=0', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 200, commentCount: 0 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.code, 200);
    assertEqual(res.data.list[0].unreadCount, 0);
  });

  await test('listMyPublished 一级评论 createTime > lastRead 计入未读', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 200, lastReadCommentTime: 1000 }
    ];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 1500 },
      { _id: 'b', caseId: 'c1', parentId: '', createTime: 800 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.data.list[0].unreadCount, 1, '仅 createTime 大于 lastRead 的评论计入');
  });

  await test('listMyPublished 回复同样计入未读', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 200, lastReadCommentTime: 1000 }
    ];
    _db.square_comments = [
      { _id: 'p1', caseId: 'c1', parentId: '', createTime: 500 },
      { _id: 'r1', caseId: 'c1', parentId: 'p1', createTime: 1500 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.data.list[0].unreadCount, 1, '未读回复应计入');
  });

  await test('listMyPublished 缺 lastReadCommentTime 视为 0 → 全部计入未读', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 200 }
    ];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 500 },
      { _id: 'b', caseId: 'c1', parentId: 'a', createTime: 600 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.data.list[0].unreadCount, 2, '历史案例缺字段时全部计为未读');
  });

  await test('listMyPublished 只返回本人发布 + 按 createTime 倒序 + 分页结构', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'mine1', _openid: 'author', status: 'published', createTime: 300 },
      { _id: 'mine2', _openid: 'author', status: 'published', createTime: 200 },
      { _id: 'other', _openid: 'someone', status: 'published', createTime: 100 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author', pageNum: 1, pageSize: 10 });
    assertEqual(res.code, 200);
    assertEqual(res.data.total, 2, '只统计本人发布');
    assertEqual(res.data.list.length, 2);
    assertEqual(res.data.list[0]._id, 'mine1', '按 createTime 倒序');
    assertEqual(res.data.hasMore, false);
  });

  // --- markCaseCommentsRead ---
  await test('markCaseCommentsRead 未登录返回 401', async function () {
    resetDB();
    _currentOpenid = '';
    var res = await square.main({ action: 'markCaseCommentsRead', caseId: 'c1' });
    assertEqual(res.code, 401);
  });

  await test('markCaseCommentsRead 缺少 caseId 返回 400', async function () {
    resetDB();
    _currentOpenid = 'author';
    var res = await square.main({ action: 'markCaseCommentsRead', openid: 'author' });
    assertEqual(res.code, 400);
  });

  await test('markCaseCommentsRead 案例不存在返回 404', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [];
    var res = await square.main({ action: 'markCaseCommentsRead', openid: 'author', caseId: 'ghost' });
    assertEqual(res.code, 404);
  });

  await test('markCaseCommentsRead 非作者返回 403', async function () {
    resetDB();
    _currentOpenid = 'visitor';
    _db.square_cases = [{ _id: 'c1', _openid: 'author' }];
    var res = await square.main({ action: 'markCaseCommentsRead', openid: 'visitor', caseId: 'c1' });
    assertEqual(res.code, 403);
    assertOk(res.message.indexOf('作者') > -1, '提示仅作者可标记已读');
  });

  await test('markCaseCommentsRead 作者成功：lastReadCommentTime 更新为当前时间', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', lastReadCommentTime: 100 }];
    var before = Date.now();
    var res = await square.main({ action: 'markCaseCommentsRead', openid: 'author', caseId: 'c1' });
    assertEqual(res.code, 200);
    assertEqual(res.data.ok, true);
    assertOk(_db.square_cases[0].lastReadCommentTime >= before, '时间戳更新为当前');
  });

  await test('markCaseCommentsRead 幂等：重复调用均成功', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [{ _id: 'c1', _openid: 'author', lastReadCommentTime: 100 }];
    var r1 = await square.main({ action: 'markCaseCommentsRead', openid: 'author', caseId: 'c1' });
    var r2 = await square.main({ action: 'markCaseCommentsRead', openid: 'author', caseId: 'c1' });
    assertEqual(r1.code, 200);
    assertEqual(r2.code, 200);
  });

  await test('端到端：作者清零后 listMyPublished 的 unreadCount 归零', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 200, lastReadCommentTime: 1000 }
    ];
    _db.square_comments = [
      { _id: 'a', caseId: 'c1', parentId: '', createTime: 1500 },
      { _id: 'b', caseId: 'c1', parentId: 'a', createTime: 1600 }
    ];
    var before = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(before.data.list[0].unreadCount, 2, '清零前未读 2 条');
    var mark = await square.main({ action: 'markCaseCommentsRead', openid: 'author', caseId: 'c1' });
    assertEqual(mark.code, 200);
    var after = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(after.data.list[0].unreadCount, 0, '清零后未读归零');
  });

  // --- V2.5.4 最后活跃时间排序 + unreadTotal ---
  await test('listMyPublished 有评论按最新评论时间排前（混合场景）', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c_old', _openid: 'author', status: 'published', createTime: 1000 },
      { _id: 'c_new', _openid: 'author', status: 'published', createTime: 2000 },
      { _id: 'c_mid', _openid: 'author', status: 'published', createTime: 1500 }
    ];
    _db.square_comments = [
      { _id: 'a1', caseId: 'c_old', parentId: '', createTime: 5000 },
      { _id: 'm1', caseId: 'c_mid', parentId: '', createTime: 1200 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.code, 200);
    var ids = res.data.list.map(function (c) { return c._id; });
    assertEqual(ids[0], 'c_old', '最新评论时间 5000 最晚 → 排最前');
    assertEqual(ids[1], 'c_new', '无评论按发布时间 2000');
    assertEqual(ids[2], 'c_mid', '评论时间 1200 早于发布时间 1500 → 按发布时间');
    assertEqual(res.data.list[0].sortTime, 5000, '排序键 = max(发布时间, 最新评论时间)');
  });

  await test('listMyPublished 最新评论时间含回复', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'ca', _openid: 'author', status: 'published', createTime: 100 },
      { _id: 'cb', _openid: 'author', status: 'published', createTime: 200 }
    ];
    _db.square_comments = [
      { _id: 'a1', caseId: 'ca', parentId: '', createTime: 300 },
      { _id: 'a2', caseId: 'ca', parentId: 'a1', createTime: 800 },
      { _id: 'b1', caseId: 'cb', parentId: '', createTime: 600 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    var ids = res.data.list.map(function (c) { return c._id; });
    assertEqual(ids[0], 'ca', '回复时间 800 最晚 → 排最前');
    assertEqual(res.data.list[0].sortTime, 800, '排序键取含回复的最新时间');
  });

  await test('listMyPublished unreadTotal 汇总全部未读', async function () {
    resetDB();
    _currentOpenid = 'author';
    _db.square_cases = [
      { _id: 'c1', _openid: 'author', status: 'published', createTime: 100, lastReadCommentTime: 1000 },
      { _id: 'c2', _openid: 'author', status: 'published', createTime: 200, lastReadCommentTime: 1000 }
    ];
    _db.square_comments = [
      { _id: 'a1', caseId: 'c1', parentId: '', createTime: 1500 },
      { _id: 'a2', caseId: 'c1', parentId: '', createTime: 1600 },
      { _id: 'b1', caseId: 'c2', parentId: '', createTime: 1200 }
    ];
    var res = await square.main({ action: 'listMyPublished', openid: 'author' });
    assertEqual(res.data.unreadTotal, 3, 'c1 未读2 + c2 未读1');
    assertEqual(res.data.total, 2);
    assertEqual(res.data.hasMore, false, '全量返回 hasMore=false');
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
