// 采购清单商品图工具：本地缓存优先，无缓存时经云函数 goods-image 从联盟 API 拉取
// 缓存结构 shopping_images：{ cat: { imgs: {idx: url}, updatedAt } }
// 面板只读缓存（图在详情页访问后回填面板展示），详情页负责拉取
// 失败记忆：云函数拉取失败 1 次 → 本设备标记停用（shopping_images_disabled），避免反复无效云调用刷报错
// （图片方案重新上线时删除该标记即可恢复）
var TTL = 30 * 86400000;

function _cache() {
  return wx.getStorageSync('shopping_images') || {};
}

function _disabled() {
  return wx.getStorageSync('shopping_images_disabled') === true;
}

function getCatImages(cat) {
  var c = _cache()[cat];
  if (c && c.imgs && Date.now() - (c.updatedAt || 0) < TTL) return c.imgs;
  return null;
}

// 详情页用：取图（缓存命中直接回；否则云函数 fetch 后写缓存）
function ensureImages(cat, goods, callback) {
  var cached = getCatImages(cat);
  if (cached) {
    callback(cached, false);
    return;
  }
  if (_disabled()) {
    callback(null, false);
    return;
  }
  var app = getApp();
  if (!app || app.globalData.cloudAvailable === false) {
    callback(null, false);
    return;
  }
  app.callCloudFunction('goods-image', {
    type: 'fetch',
    cat: cat,
    goods: goods.map(function (g, idx) {
      return { idx: idx, name: g.nameShort || g.name, price: g.price };
    })
  }, { timeout: 15000 }).then(function (res) {
    if (res && res.code === 0 && res.images && res.images.length) {
      var imgs = {};
      res.images.forEach(function (it) { if (it.img) imgs[it.idx] = it.img; });
      var cache = _cache();
      cache[cat] = { imgs: imgs, updatedAt: Date.now() };
      wx.setStorageSync('shopping_images', cache);
      callback(imgs, true);
    } else {
      wx.setStorageSync('shopping_images_disabled', true);
      callback(null, false);
    }
  }).catch(function () {
    wx.setStorageSync('shopping_images_disabled', true);
    callback(null, false);
  });
}

// 把图片 map 合并进 goods 数组（返回新数组，不改原数据）
function applyToGoods(goods, imgs) {
  if (!imgs) return goods;
  return goods.map(function (g, idx) {
    return imgs[idx] ? Object.assign({}, g, { img: imgs[idx] }) : g;
  });
}

module.exports = {
  getCatImages: getCatImages,
  ensureImages: ensureImages,
  applyToGoods: applyToGoods
};
