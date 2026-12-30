// goods-image 云函数：采购清单商品图
// 数据流：前端传类别商品清单 → 京东联盟 jd.union.open.goods.search 关键词搜图 →
//        取首个有图结果（优先自营、名称词命中）→ 存云DB goods_images（30天TTL）→ 返回前端
// 密钥安全：appKey/appSecret 只存在本云函数，不进前端代码
var cloud = require('wx-server-sdk');
var crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();

// ===== 京东联盟开放 API 配置（AppSecret 请在联盟后台重置后更新）=====
var JD_CONFIG = {
  appKey: 'FILL_APP_KEY',       // ← 32位 AppKey（用户补填）
  appSecret: 'FILL_APP_SECRET', // ← 64位 AppSecret（用户补填）
  gateway: 'https://api.jd.com/routerjson',
  method: 'jd.union.open.goods.search',
  apiVersion: '1.0'
};

var TTL_DAYS = 30;

// ===== 签名：key 升序拼 k+v，首尾夹 secret，大写 MD5 =====
function _sign(params, secret) {
  var keys = Object.keys(params).sort();
  var concat = keys.map(function (k) { return k + params[k]; }).join('');
  return crypto.createHash('md5').update(secret + concat + secret, 'utf8').digest('hex').toUpperCase();
}

// 北京时间 yyyy-MM-dd HH:mm:ss（联盟网关要求）
function _beijingNow() {
  return new Date(Date.now() + 8 * 3600 * 1000)
    .toISOString().replace('T', ' ').substring(0, 19);
}

// HTTPS POST 调联盟网关
function _callGateway(keyword) {
  var biz = JSON.stringify({
    goodsReqDTO: { keyword: keyword, pageIndex: 1, pageSize: 5 }
  });
  var params = {
    '360buy_param_json': biz,
    app_key: JD_CONFIG.appKey,
    method: JD_CONFIG.method,
    sign_method: 'md5',
    timestamp: _beijingNow(),
    v: JD_CONFIG.apiVersion
  };
  params.sign = _sign(params, JD_CONFIG.appSecret);

  var body = Object.keys(params)
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); })
    .join('&');

  return new Promise(function (resolve, reject) {
    var https = require('https');
    var url = new URL(JD_CONFIG.gateway);
    var req = https.request({
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
        'Content-Length': Buffer.byteLength(body)
      },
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
    req.write(body);
    req.end();
  });
}

// 解析 search 结果，挑最优图：
// 1) 必须有图 2) 优先自营(owner=g) 3) 优先名称词命中多 4) 价格差小
function _pickBest(resBody, refPrice, nameTokens) {
  var root = resBody['jd_union_open_goods_search_responce'];
  if (!root || !root.queryResult) return { error: '网关无 queryResult' };
  var qr;
  try { qr = JSON.parse(root.queryResult); } catch (e) { return { error: 'queryResult 解析失败' }; }
  if (qr.code && qr.code !== 200) return { error: '联盟API错误 ' + qr.code + ': ' + (qr.message || '') };
  var list = (qr.data || []);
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
    if (score > bestScore) { bestScore = score; best = { img: img, skuId: String(g.skuId || ''), skuName: skuName, price: price }; }
  });
  return best ? best : { error: '无可用结果' };
}

function _tokens(name) {
  // 简易分词：按常见分隔符切段，≥2字才参与命中
  var segs = String(name).split(/[\s+|，,、（）()\[\]]+/);
  return segs.filter(function (s) { return s.length >= 2; }).slice(0, 6);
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
    var pick = { error: '跳过' };
    try {
      var resBody = await _callGateway(g.name);
      pick = _pickBest(resBody, g.price, _tokens(g.name));
    } catch (e) {
      pick = { error: e.message || '网关调用失败' };
    }
    if (pick.img) {
      var doc = {
        cat: cat, idx: g.idx, img: pick.img,
        skuId: pick.skuId, skuName: pick.skuName, price: pick.price,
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
      results.push({ idx: g.idx, img: pick.img });
    }
  }
  return { images: results };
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
      if (f.error) return { code: 1, message: f.error };
      return { code: 0, images: f.images || [] };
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
