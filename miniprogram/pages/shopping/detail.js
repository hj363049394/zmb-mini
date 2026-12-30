// 采购详情页：单类别商品推荐（V3 精简版）
// 流程：看要点 → 跳京东下单 → 回清单勾「买好」记账（无中间态）
// 勾选与记账联动逻辑统一走 utils/shopping-bill.js（与清单面板两端一致）
var shoppingData = require('../../data/shoppingData.js');
var tipsData = require('../../data/shoppingTips.js');
var billUtil = require('../../utils/shopping-bill.js');
var imgUtil = require('../../utils/shopping-images.js');

Page({
  data: {
    cat: '',
    catIcon: '🛒',
    stage: '',
    room: '',
    goods: [],
    checked: false,
    cheapestIdx: -1,
    hasTips: false,
    // 买好记账弹窗（双按钮语义）
    checkPopup: { show: false, amount: '', amountNum: 0 },
    // 采购要点弹窗
    tipsPopup: { show: false, tip: null }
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
    // 商品图：缓存优先，未命中走云函数联盟API拉取（异步回填）
    var cachedImgs = imgUtil.getCatImages(cat);
    if (cachedImgs) goods = imgUtil.applyToGoods(goods, cachedImgs);

    // 最低价标记（辅助决策；佣金为运营数据不对用户展示）
    var cheapestIdx = -1, minPrice = Infinity;
    goods.forEach(function (g, i) {
      if (g.price < minPrice) { minPrice = g.price; cheapestIdx = i; }
    });

    this.setData({
      cat: cat,
      catIcon: shoppingData.getCatIcon(cat),
      stage: meta.stage,
      room: meta.room,
      goods: goods,
      checked: this._effectiveChecked(cat),
      cheapestIdx: cheapestIdx,
      hasTips: tipsData.hasTips(cat)
    });
    wx.setNavigationBarTitle({ title: cat });
    this._loadImages();
  },

  // 采购要点弹窗
  onShowTips: function () {
    var tip = tipsData.getTips(this.data.cat);
    if (!tip) return;
    this.setData({ tipsPopup: { show: true, tip: tip } });
  },

  onCloseTips: function () {
    this.setData({ 'tipsPopup.show': false });
  },

  // 阻止冒泡占位
  noop: function () {},

  // 拉取商品图（无缓存时经云函数调联盟API；成功后面板缓存同步生效）
  // 每次进入页面只尝试一次，避免拉取失败反复消耗联盟API配额
  _loadImages: function () {
    if (this._imgTried) return;
    this._imgTried = true;
    var that = this;
    if (this.data.goods.length && this.data.goods[0].img) return;
    imgUtil.ensureImages(this.data.cat, this.data.goods, function (imgs) {
      if (imgs) {
        that.setData({ goods: imgUtil.applyToGoods(that.data.goods, imgs) });
      }
    });
  },

  // 有效勾选：shopping_checked 或 软装清单已完成物品的映射类别（软装页勾完成 → 详情页同步显示已买好）
  _effectiveChecked: function (cat) {
    if (billUtil.isChecked(cat)) return true;
    var sfId = billUtil.getSfItemId(cat);
    if (!sfId) return false;
    return (wx.getStorageSync('sf_completed_items') || []).indexOf(sfId) !== -1;
  },

  onShow: function () {
    // 从京东/软装页返回后刷新勾选状态
    this.setData({ checked: this._effectiveChecked(this.data.cat) });
  },

  // ===== 标记买好（记账弹窗，与面板一致）=====

  onToggleChecked: function () {
    var cat = this.data.cat;
    if (this._effectiveChecked(cat)) {
      billUtil.uncheckCategory(cat);
      this.setData({ checked: false });
      wx.showToast({ title: '已取消', icon: 'none', duration: 800 });
      return;
    }
    this.setData({ checkPopup: { show: true, amount: '', amountNum: 0 } });
  },

  // 弹窗：金额输入（限 9 位整数防溢出）
  onCheckAmountInput: function (e) {
    var raw = (e.detail.value || '').replace(/^0+(?=\d)/, '');
    var parts = raw.split('.');
    if (parts[0].length > 9) parts[0] = parts[0].slice(0, 9);
    if (parts[1]) parts[1] = parts[1].slice(0, 2);
    var val = parts[1] !== undefined ? parts[0] + '.' + parts[1] : parts[0];
    this.setData({ 'checkPopup.amount': val, 'checkPopup.amountNum': Number(val) || 0 });
  },

  onCloseCheckPopup: function () {
    this.setData({ 'checkPopup.show': false });
  },

  onConfirmCheck: function () {
    var popup = this.data.checkPopup;
    var res = billUtil.checkCategory(this.data.cat, popup.amountNum);
    this.setData({ checkPopup: { show: false, amount: '', amountNum: 0 }, checked: true });
    if (res.billSaved) {
      wx.showToast({ title: '已记账 ¥' + popup.amountNum, icon: 'none', duration: 1500 });
    } else if (res.syncing) {
      wx.showToast({ title: '已同步待办', icon: 'success', duration: 900 });
    } else {
      wx.showToast({ title: '已标记买好', icon: 'success', duration: 900 });
    }
  },

  // ===== 去京东：直跳京东购物小程序，失败降级复制长链 =====

  onGoCompare: function (e) {
    var that = this;
    var url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.navigateToMiniProgram({
      appId: 'wx91d27dbf599dff74', // 京东购物小程序
      path: 'pages/union/proxy/proxy?spreadUrl=' + encodeURIComponent(url),
      fail: function () {
        that._copyLink(url);
      }
    });
  },

  _copyLink: function (url) {
    wx.setClipboardData({
      data: url,
      success: function () {
        wx.showModal({
          title: '商品链接已复制',
          content: '打开京东APP粘贴该链接，即可查看商品领券下单。通过链接下单会支持小程序持续更新～',
          confirmText: '知道了',
          showCancel: false
        });
      }
    });
  }
});
