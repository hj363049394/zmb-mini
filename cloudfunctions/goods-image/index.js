// goods-image 云函数：采购清单商品图
// 数据流：前端传类别商品清单 → 京东联盟关键词搜图（按官方开放平台文档）→
//        取首个有图结果（优先自营、名称词命中）→ 存云DB goods_images（30天TTL）→ 返回前端
// 官方文档要点（media.jd.com 新手引导-API权限管理）：
//   网关 https://router.jd.com/api；业务参数键名 param_json；系统参数含 format=json；
//   签名 = 大写MD5(appSecret + 参数按key升序拼k+v + appSecret)；时间 GMT+8 yyyy-MM-dd HH:mm:ss
//   关键词商品查询为「申请」制接口：主用 jd.union.open.goods.search，权限报错自动降级 goods.query
var cloud = require('wx-server-sdk');
var crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

// ===== 京东联盟开放 API 配置（appkey/secretkey 来自 推广管理→网站/社交媒体管理 的审核通过媒体）=====
var JD_CONFIG = {
  appKey: '35b1d88cf5cc9aca26065eb09a7c24f1',
  appSecret: 'a7faf80ff2984dd2802185acfbf9e8bc',
  gateway: 'https://router.jd.com/api',
  // goods.search 在 router.jd.com 不存在（实测 code15），主用 goods.query（关键词商品查询，申请制）
  methods: ['jd.union.open.goods.query', 'jd.union.open.goods.search'],
  apiVersion: '1.0'
};

var TTL_DAYS = 30;

// ===== 签名：key 升序拼 k+v，首尾夹 appSecret，大写 MD5 =====
function _sign(params, secret) {
  var keys = Object.keys(params).sort();
  var concat = keys.map(function (k) { return k + params[k]; }).join('');
  return crypto.createHash('md5').update(secret + concat + secret, 'utf8').digest('hex').toUpperCase();
}

// 北京时间 yyyy-MM-dd HH:mm:ss（联盟网关要求 GMT+8）
function _beijingNow() {
  return new Date(Date.now() + 8 * 3600 * 1000)
    .toISOString().replace('T', ' ').substring(0, 19);
}

// HTTPS 调联盟网关（GET，官方示例即 query 形式）
function _callGateway(keyword, method) {
  var biz = JSON.stringify({
    goodsReqDTO: { keyword: keyword, pageIndex: 1, pageSize: 5 }
  });
  var params = {
    param_json: biz,
    app_key: JD_CONFIG.appKey,
    format: 'json',
    method: method,
    sign_method: 'md5',
    timestamp: _beijingNow(),
    v: JD_CONFIG.apiVersion
  };
  params.sign = _sign(params, JD_CONFIG.appSecret);

  var qs = Object.keys(params)
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); })
    .join('&');

  return new Promise(function (resolve, reject) {
    var https = require('https');
    var url = new URL(JD_CONFIG.gateway);
    var req = https.request({
      hostname: url.hostname,
      path: url.pathname + '?' + qs,
      method: 'GET',
      timeout: 8000
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (e) {
          reject(new Error('网关响应解析失败'));
        }
      });
    });
    req.on('timeout', function () { req.destroy(new Error('网关超时')); });
    req.on('error', reject);
    req.end();
  });
}

// 简易分词：按常见分隔符切段，≥2字才参与命中
function _tokens(name) {
  var segs = String(name).split(/[\s+|，,、（）()\[\]]+/);
  return segs.filter(function (s) { return s.length >= 2; }).slice(0, 6);
}

// 解析响应：{best:{img,skuId,skuName,price}} 或 {error}
// 挑最优：1) 必须有图 2) 优先自营(owner=g) 3) 名称词命中多 4) 价格差小
function _parseSearch(resBody, refPrice, nameTokens) {
  var root = resBody['jd_union_open_goods_query_response'] ||
             resBody['jd_union_open_goods_search_response'] ||
             resBody['jd_union_open_goods_query_responce'] ||
             resBody['jd_union_open_goods_search_responce'];
  if (!root || !root.queryResult) return { error: '网关无 queryResult' };
  var qr;
  try { qr = JSON.parse(root.queryResult); } catch (e) { return { error: 'queryResult 解析失败' }; }
  if (qr.code && qr.code !== 200) {
    return { error: '联盟API ' + qr.code + ': ' + (qr.message || '') };
  }
  var list = qr.data || [];
  var best = null, bestScore = -1;
  list.forEach(function (g) {
    var img = g.imageInfo && g.imageInfo.imageList && g.imageInfo.imageList[0] && g.imageInfo.imageList[0].url;
    if (!img) return;
    var skuName = g.skuName || '';
    var hit = 0;
    (nameTokens || []).forEach(function (t) { if (t && skuName.indexOf(t) !== -1) hit++; });
    var price = g.priceInfo && Number(g.priceInfo.price) || 0;
    var priceDiff = refPrice > 0 && price > 0 ? Math.abs(price - refPrice) / refPrice : 0.5;
    var score = hit * 10 + (g.owner === 'g' ? 3 : 0) - priceDiff * 5;
    if (score > bestScore) {
      bestScore = score;
      best = { img: img, skuId: String(g.skuId || ''), skuName: skuName, price: price };
    }
  });
  return best ? { best: best } : { error: '无可用结果' };
}

// 依次尝试多个接口（search 权限报错时降级 query）
async function _searchWithFallback(keyword, refPrice, nameTokens) {
  var last = { error: '未调用' };
  for (var i = 0; i < JD_CONFIG.methods.length; i++) {
    try {
      var body = await _callGateway(keyword, JD_CONFIG.methods[i]);
      last = _parseSearch(body, refPrice, nameTokens);
      if (last.best) return last;
    } catch (e) {
      last = { error: e.message || '网关调用失败' };
    }
  }
  return last;
}

// ===== DB =====
function _ensureCollection() {
  return db.createCollection('goods_images').catch(function () {});
}

async function _fetchCat(cat, goods, force) {
  if (!JD_CONFIG.appKey || JD_CONFIG.appKey === 'FILL_APP_KEY') {
    return { error: '云函数密钥未配置（goods-image/config）' };
  }
  await _ensureCollection();
  var now = Date.now();
  var results = [];
  var lastError = '';
  for (var i = 0; i < goods.length; i++) {
    var g = goods[i];
    var docId = (cat + '_' + g.idx).replace(/\//g, '_');
    if (!force) {
      try {
        var exist = await db.collection('goods_images').doc(docId).get();
        var old = exist.data;
        if (old && old.img && now - (old.updatedAt || 0) < TTL_DAYS * 86400000) {
          results.push({ idx: g.idx, img: old.img });
          continue;
        }
      } catch (e) { /* 无缓存，继续拉取 */ }
    }
    var pick = await _searchWithFallback(g.name, g.price, _tokens(g.name));
    if (pick.best) {
      var doc = {
        cat: cat, idx: g.idx, img: pick.best.img,
        skuId: pick.best.skuId, skuName: pick.best.skuName, price: pick.best.price,
        updatedAt: now
      };
      try {
        var has = await db.collection('goods_images').doc(docId).get().then(function () { return true; }).catch(function () { return false; });
        if (has) {
          await db.collection('goods_images').doc(docId).update({ data: doc });
        } else {
          doc._id = docId;
          await db.collection('goods_images').add({ data: doc });
        }
      } catch (e) { /* 存储失败不阻塞返回 */ }
      results.push({ idx: g.idx, img: pick.best.img });
    } else if (pick.error) {
      lastError = pick.error;
    }
  }
  return { images: results, error: results.length ? '' : lastError };
}

async function _getCat(cat) {
  try {
    var snap = await db.collection('goods_images').where({ cat: cat }).get();
    return {
      images: snap.data.map(function (d) { return { idx: d.idx, img: d.img }; })
    };
  } catch (e) {
    return { images: [] };
  }
}

// ===== 入口 =====
exports.main = async function (event) {
  var type = event.type || 'get';
  try {
    if (type === 'get') {
      var r = await _getCat(event.cat || '');
      return { code: 0, images: r.images || [] };
    }
    if (type === 'fetch') {
      var f = await _fetchCat(event.cat || '', event.goods || [], event.force === true);
      if (f.error && !(f.images || []).length) return { code: 1, message: f.error };
      return { code: 0, images: f.images || [], partialError: f.error || '' };
    }
    if (type === 'stats') {
      // 控制台排查用：统计已缓存图片数
      var count = await db.collection('goods_images').count();
      return { code: 0, total: count.total };
    }
    return { code: 1, message: '未知 type' };
  } catch (e) {
    return { code: 1, message: e.message || '服务异常' };
  }
};
