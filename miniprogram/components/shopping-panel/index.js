// shopping-panel 采购清单面板（V2 归一方案）
// 挂在记账 Tab 内，与记账账单切换展示
// 数据源：data/shoppingData.js（38类别/146商品/京东联盟推广位）
// 待办互通：类别勾选 → 自动勾掉待办对应「购买材料」项；待办全勾 → 清单自动显示买齐
var shoppingData = require('../../data/shoppingData.js');
var tipsData = require('../../data/shoppingTips.js');
var billUtil = require('../../utils/shopping-bill.js');
var imgUtil = require('../../utils/shopping-images.js');

// 阶段组 → 子阶段 ID 映射（用于从进度状态推导时间轴 done/current/future）
var STAGE_SUBS = {
  '水电': ['sub_sd'],
  '防水': ['sub_fs'],
  '瓦工': ['sub_wg'],
  '油漆': ['sub_yq'],
  '美缝': ['sub_mf'],
  '安装收尾': ['sub_cwd', 'sub_cg', 'sub_dzg', 'sub_men', 'sub_db', 'sub_kg', 'sub_dj', 'sub_wy', 'sub_cl'],
  '软装': ['sub_bj', 'sub_tf', 'sub_rz']
};

// 待办/记账互通逻辑已抽到 utils/shopping-bill.js（面板与详情页共用）
var ROOM_ORDER = ['全屋', '客厅', '卧室', '厨房', '卫浴', '阳台'];

Component({
  properties: {
    // 外部可控制显隐（wx:if 已隔离生命周期，这里备用）
    active: {
      type: Boolean,
      value: false
    }
  },

  data: {
    dim: 'stage', // stage=按装修阶段 | room=按房间空间
    stageGroups: [],
    roomGroups: [],
    stats: { categories: 0, goods: 0 },
    checkedCount: 0,
    expanded: {},  // 类别展开态（商品推荐列表）
    checkPopup: { show: false, cat: '', amount: '', amountNum: 0 }, // 买齐记账弹窗
    tipsPopup: { show: false, cat: '', icon: '', tip: null },       // 采购要点弹窗
    customPopup: { show: false, stage: '', name: '' }               // 自定义采购项弹窗
  },

  lifetimes: {
    attached: function () {
      this._refresh();
    }
  },

  methods: {
    _refresh: function () {
      var type = wx.getStorageSync('decoration_type') || 'rough';
      var subStatus = wx.getStorageSync(type + '_subStageStatus') || {};
      var checked = wx.getStorageSync('shopping_checked') || [];
      var decided = billUtil.getDecided();
      var customs = this._customsByStage();

      this.setData({
        stageGroups: this._buildStageGroups(subStatus, checked, decided, customs),
        roomGroups: this._buildRoomGroups(checked, decided),
        stats: shoppingData.getStats(),
        checkedCount: checked.length
      });
    },

    // 自定义采购项：{stage: [{name, checked}]}，存 shopping_custom
    _customsByStage: function () {
      var all = wx.getStorageSync('shopping_custom') || {};
      var byStage = {};
      var order = shoppingData.stageOrder;
      for (var i = 0; i < order.length; i++) {
        var list = all[order[i]] || [];
        if (list.length) byStage[order[i]] = list;
      }
      return byStage;
    },

    // 商品图合并进构建数据（只读本地缓存；图在详情页访问时拉取）
    _withImages: function (goods, cat) {
      return imgUtil.applyToGoods(goods, imgUtil.getCatImages(cat));
    },

    // 推导时间轴组状态：组内子阶段全部completed→done；任一in_progress→current；否则future
    _stageStatus: function (stageName, subStatus) {
      var subs = STAGE_SUBS[stageName] || [];
      if (!subs.length) return 'future';
      var doneCount = 0;
      for (var i = 0; i < subs.length; i++) {
        var s = subStatus[subs[i]];
        if (s === 'in_progress') return 'current';
        if (s === 'completed') doneCount++;
      }
      if (doneCount === subs.length) return 'done';
      // 已过阶段（后续组有进行中）也算 done
      return doneCount > 0 ? 'done' : 'future';
    },

    _buildStageGroups: function (subStatus, checked, decided, customs) {
      var that = this;
      var groups = [];
      var order = shoppingData.stageOrder;
      for (var i = 0; i < order.length; i++) {
        var stage = order[i];
        var cats = shoppingData.getCategoriesByStage(stage);
        if (!cats.length) continue;
        // 类别按空间子分组（mockup 的房间子标签）
        var roomMap = {};
        var roomOrder = [];
          cats.forEach(function (c) {
          if (!roomMap[c.room]) { roomMap[c.room] = []; roomOrder.push(c.room); }
          roomMap[c.room].push({
            name: c.name,
            icon: shoppingData.getCatIcon(c.name),
            checked: checked.indexOf(c.name) !== -1,
            decided: decided[c.name] || null,
            hasTips: tipsData.hasTips(c.name),
            goods: that._withImages(c.goods, c.name),
            firstGoods: c.goods[0] || null
          });
        });
        var rooms = roomOrder.map(function (r) { return { room: r, categories: roomMap[r] }; });
        groups.push({
          stage: stage,
          status: that._stageStatus(stage, subStatus),
          rooms: rooms,
          customs: customs[stage] || [],
          total: cats.reduce(function (s, c) { return s + c.goods.length; }, 0)
        });
      }
      return groups;
    },

    _buildRoomGroups: function (checked, decided) {
      var that = this;
      var groups = [];
      for (var i = 0; i < ROOM_ORDER.length; i++) {
        var room = ROOM_ORDER[i];
        var cats = shoppingData.getCategoriesByRoom(room);
        if (!cats.length) continue;
        var stageMap = {};
        var stageOrder = [];
        cats.forEach(function (c) {
          if (!stageMap[c.stage]) { stageMap[c.stage] = []; stageOrder.push(c.stage); }
          stageMap[c.stage].push({
            name: c.name,
            icon: shoppingData.getCatIcon(c.name),
            checked: checked.indexOf(c.name) !== -1,
            decided: decided[c.name] || null,
            goods: that._withImages(c.goods, c.name),
            firstGoods: c.goods[0] || null
          });
        });
        groups.push({
          room: room,
          stages: stageOrder.map(function (st) { return { stage: st, categories: stageMap[st] }; }),
          total: cats.reduce(function (s, c) { return s + c.goods.length; }, 0)
        });
      }
      return groups;
    },

    // ===== 交互 =====

    // 维度切换
    onDimSwitch: function (e) {
      this.setData({ dim: e.currentTarget.dataset.dim });
    },

    // 类别展开/收起商品推荐
    onToggleExpand: function (e) {
      var cat = e.currentTarget.dataset.cat;
      var expanded = this.data.expanded;
      expanded[cat] = !expanded[cat];
      this.setData({ expanded: expanded });
    },

    // ===== 采购要点弹窗 =====

    onShowTips: function (e) {
      var cat = e.currentTarget.dataset.cat;
      var tip = tipsData.getTips(cat);
      if (!tip) return;
      this.setData({
        tipsPopup: { show: true, cat: cat, icon: shoppingData.getCatIcon(cat), tip: tip }
      });
    },

    onCloseTips: function () {
      this.setData({ 'tipsPopup.show': false });
    },

    // ===== 自定义采购项 =====

    onOpenCustom: function (e) {
      this.setData({ customPopup: { show: true, stage: e.currentTarget.dataset.stage, name: '' } });
    },

    onCustomNameInput: function (e) {
      this.setData({ 'customPopup.name': e.detail.value });
    },

    onCloseCustom: function () {
      this.setData({ 'customPopup.show': false });
    },

    onConfirmCustom: function () {
      var popup = this.data.customPopup;
      var name = (popup.name || '').trim();
      if (!name) {
        wx.showToast({ title: '填一下物品名称', icon: 'none' });
        return;
      }
      var all = wx.getStorageSync('shopping_custom') || {};
      if (!all[popup.stage]) all[popup.stage] = [];
      all[popup.stage].push({ name: name, checked: false, custom: true });
      wx.setStorageSync('shopping_custom', all);
      this.setData({ customPopup: { show: false, stage: '', name: '' } });
      this._refresh();
      wx.showToast({ title: '已添加', icon: 'success', duration: 800 });
    },

    // 自定义项勾选（只标记，不记账不联动待办）
    onToggleCustom: function (e) {
      var stage = e.currentTarget.dataset.stage;
      var idx = Number(e.currentTarget.dataset.idx);
      var all = wx.getStorageSync('shopping_custom') || {};
      if (!all[stage] || !all[stage][idx]) return;
      all[stage][idx].checked = !all[stage][idx].checked;
      wx.setStorageSync('shopping_custom', all);
      this._refresh();
    },

    // 自定义项删除（长按）
    onRemoveCustom: function (e) {
      var stage = e.currentTarget.dataset.stage;
      var idx = Number(e.currentTarget.dataset.idx);
      var all = wx.getStorageSync('shopping_custom') || {};
      if (!all[stage] || !all[stage][idx]) return;
      var that = this;
      wx.showModal({
        title: '删除采购项',
        content: '确定删除「' + all[stage][idx].name + '」？',
        confirmColor: '#DC2626',
        success: function (res) {
          if (res.confirm) {
            all[stage].splice(idx, 1);
            if (!all[stage].length) delete all[stage];
            wx.setStorageSync('shopping_custom', all);
            that._refresh();
          }
        }
      });
    },

    // ===== 买齐勾选（双按钮语义）=====

    // 类别勾选：未勾选 → 弹金额弹窗（主按钮按是否填金额切换语义）；已勾选 → 直接取消
    onToggleChecked: function (e) {
      var cat = e.currentTarget.dataset.cat;
      if (billUtil.isChecked(cat)) {
        billUtil.uncheckCategory(cat);
        this._refresh();
        this.triggerEvent('checkedchange', { checkedCount: (wx.getStorageSync('shopping_checked') || []).length });
        wx.showToast({ title: '已取消买齐', icon: 'none', duration: 800 });
        return;
      }
      var decided = billUtil.getDecidedOf(cat);
      this.setData({
        checkPopup: {
          show: true,
          cat: cat,
          amount: decided && decided.price > 0 ? String(decided.price) : '',
          amountNum: decided && decided.price > 0 ? decided.price : 0
        }
      });
    },

    // 弹窗：金额输入（type=digit）
    onAmountInput: function (e) {
      var num = Number(e.detail.value) || 0;
      this.setData({ 'checkPopup.amount': e.detail.value, 'checkPopup.amountNum': num });
    },

    // 弹窗：关闭
    onCloseCheckPopup: function () {
      this.setData({ 'checkPopup.show': false });
    },

    // 阻止冒泡占位
    noop: function () {},

    // 弹窗：主按钮（填了金额→记账；没填→只标记）
    onConfirmCheck: function () {
      var popup = this.data.checkPopup;
      if (!popup.cat) return;
      var res = billUtil.checkCategory(popup.cat, popup.amountNum);
      this.setData({ checkPopup: { show: false, cat: '', amount: '', amountNum: 0 } });
      this._refresh();
      this.triggerEvent('checkedchange', { checkedCount: (wx.getStorageSync('shopping_checked') || []).length });
      if (res.billSaved) {
        wx.showToast({ title: '已记账 ¥' + popup.amountNum, icon: 'none', duration: 1500 });
      } else if (res.syncing) {
        wx.showToast({ title: '已买齐·待办同步', icon: 'success', duration: 900 });
      } else {
        wx.showToast({ title: '已标记买齐', icon: 'success', duration: 900 });
      }
    },

    // 类别展开/收起商品推荐
    onToggleExpand: function (e) {
      var cat = e.currentTarget.dataset.cat;
      var expanded = this.data.expanded;
      expanded[cat] = !expanded[cat];
      this.setData({ expanded: expanded });
    },

    // 类别勾选：标记该类材料已买齐（资产视角）
    // 已勾选 → 直接取消；未勾选 → 弹出记账弹窗（预填已定型号价格，可留空只标记）
    onToggleChecked: function (e) {
      var cat = e.currentTarget.dataset.cat;
      if (billUtil.isChecked(cat)) {
        billUtil.uncheckCategory(cat);
        this._refresh();
        this.triggerEvent('checkedchange', { checkedCount: (wx.getStorageSync('shopping_checked') || []).length });
        wx.showToast({ title: '已取消买齐', icon: 'none', duration: 800 });
        return;
      }
      var decided = billUtil.getDecidedOf(cat);
      this.setData({
        checkPopup: {
          show: true,
          cat: cat,
          amount: decided && decided.price > 0 ? String(decided.price) : '',
          amountNum: decided && decided.price > 0 ? decided.price : 0
        }
      });
    },

    // 弹窗：金额输入（type=digit）
    onAmountInput: function (e) {
      var num = Number(e.detail.value) || 0;
      this.setData({ 'checkPopup.amount': e.detail.value, 'checkPopup.amountNum': num });
    },

    // 弹窗：关闭
    onCloseCheckPopup: function () {
      this.setData({ 'checkPopup.show': false });
    },

    // 阻止冒泡占位
    noop: function () {},

    // 弹窗：确认 → 勾选买齐 + 待办同步 + 记账（金额>0 时）
    onConfirmCheck: function () {
      var popup = this.data.checkPopup;
      if (!popup.cat) return;
      var res = billUtil.checkCategory(popup.cat, popup.amountNum);
      this.setData({ checkPopup: { show: false, cat: '', amount: '', amountNum: 0 } });
      this._refresh();
      this.triggerEvent('checkedchange', { checkedCount: (wx.getStorageSync('shopping_checked') || []).length });
      if (res.billSaved) {
        wx.showToast({ title: '已买齐，记账 ¥' + popup.amountNum, icon: 'none', duration: 1500 });
      } else if (res.syncing) {
        wx.showToast({ title: '已买齐·待办同步', icon: 'success', duration: 900 });
      } else {
        wx.showToast({ title: '已标记买齐', icon: 'success', duration: 900 });
      }
    },

    // 去比价：优先直跳京东购物小程序（union-click 长链透传，归因走推广位 cmy82cdd30qhqol0iq8pehml6）
    // 跳转被取消/不支持时降级为复制长链引导京东APP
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

    // 降级：复制联盟长链 → 引导打开京东APP粘贴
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

    // 跳详情页（三档推荐 + 全部商品）
    onOpenDetail: function (e) {
      var cat = e.currentTarget.dataset.cat;
      var from = e.currentTarget.dataset.from; // stage|room（返回时恢复视图）
      wx.navigateTo({ url: '/pages/shopping/detail?cat=' + encodeURIComponent(cat) + '&from=' + (from || 'stage') });
    },

    // 对外刷新（页面 onShow 时调用）
    refresh: function () {
      this._refresh();
    }
  }
});
