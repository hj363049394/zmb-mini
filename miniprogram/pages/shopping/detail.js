// 采购详情页：单类别全部商品比价（V2 屏2）
// 顶部类别卡（勾选买齐）+ 商品推荐列表（去比价/标记已定）
var shoppingData = require('../../data/shoppingData.js');

Page({
  data: {
    cat: '',
    stage: '',
    room: '',
    goods: [],
    checked: false,
    pickedIdx: -1,
    cheapestIdx: -1,
    bestCommissionIdx: -1
  },

  onLoad: function (options) {
    var cat = options.cat ? decodeURIComponent(options.cat) : '';
    var meta = shoppingData.categories[cat];
    if (!meta) {
      wx.showToast({ title: '类别不存在', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 800);
      return;
    }
    var goods = shoppingData.getGoodsByCategory(cat);
    var checked = wx.getStorageSync('shopping_checked') || [];
    var picked = wx.getStorageSync('shopping_picked') || {};

    // 最便宜 + 最高佣金标记（辅助比价决策）
    var cheapestIdx = -1, bestCommissionIdx = -1, minPrice = Infinity, maxComm = -1;
    goods.forEach(function (g, i) {
      if (g.price < minPrice) { minPrice = g.price; cheapestIdx = i; }
      if (g.commission > maxComm) { maxComm = g.commission; bestCommissionIdx = i; }
    });

    this.setData({
      cat: cat,
      stage: meta.stage,
      room: meta.room,
      goods: goods,
      checked: checked.indexOf(cat) !== -1,
      pickedIdx: picked[cat] !== undefined ? picked[cat] : -1,
      cheapestIdx: cheapestIdx,
      bestCommissionIdx: bestCommissionIdx
    });
    wx.setNavigationBarTitle({ title: cat });
  },

  // 标记买齐（与清单页勾选同步）
  onToggleChecked: function () {
    var cat = this.data.cat;
    var checked = wx.getStorageSync('shopping_checked') || [];
    var idx = checked.indexOf(cat);
    if (idx === -1) {
      checked.push(cat);
      wx.showToast({ title: '已标记买齐', icon: 'success', duration: 800 });
    } else {
      checked.splice(idx, 1);
    }
    wx.setStorageSync('shopping_checked', checked);
    this.setData({ checked: idx === -1 });
  },

  // 去比价：优先直跳京东购物小程序（联盟归因透传），失败降级为复制长链引导京东APP
  // 京东购物小程序 open-type=launchApp 的 app-parameter 传 union-click 长链，归因不丢
  onGoCompare: function (e) {
    var that = this;
    var url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.navigateToMiniProgram({
      appId: 'wx91d27dbf599dff74', // 京东购物小程序
      path: 'pages/union/proxy/proxy?spreadUrl=' + encodeURIComponent(url),
      fail: function () {
        // 用户取消/环境不支持 → 降级复制链接
        that._copyLink(url);
      }
    });
  },

  // 降级方案：复制联盟长链 → 引导打开京东APP粘贴
  _copyLink: function (url) {
    wx.setClipboardData({
      data: url,
      success: function () {
        wx.showModal({
          title: '比价链接已复制',
          content: '打开京东APP粘贴该链接，即可查看商品领券下单。通过链接下单会支持小程序持续更新～',
          confirmText: '知道了',
          showCancel: false
        });
      }
    });
  },

  // 标记已定型号
  onPickGoods: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var cat = this.data.cat;
    var picked = wx.getStorageSync('shopping_picked') || {};
    if (picked[cat] === idx) {
      delete picked[cat];
      this.setData({ pickedIdx: -1 });
    } else {
      picked[cat] = idx;
      this.setData({ pickedIdx: idx });
      wx.showToast({ title: '已标记选定型号', icon: 'success', duration: 800 });
    }
    wx.setStorageSync('shopping_picked', picked);
  }
});
