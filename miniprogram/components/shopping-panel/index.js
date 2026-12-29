// shopping-panel 采购清单面板（V2 归一方案）
// 挂在记账 Tab 内，与记账账单切换展示
// 数据源：data/shoppingData.js（38类别/146商品/京东联盟推广位）
// 待办互通：类别勾选 → 自动勾掉待办对应「购买材料」项；待办全勾 → 清单自动显示买齐
var shoppingData = require('../../data/shoppingData.js');
var todoStore = require('../../data/todoStore.js');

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

// 类别 ↔ 待办「购买材料」项映射（checkKey=未开始子阶段虚拟项；keywords=已开始子阶段真实待办标题匹配）
var CAT_TODO_MAP = {
  '电线':       { checkKeys: ['sub_cj_next_prepare_3', 'sub_cj_next_prepare_4', 'sub_cj_next_prepare_5'], keywords: ['铜线'] },
  'PVC线管':    { checkKeys: ['sub_cj_next_prepare_2'], keywords: ['线管'] },
  'PPR水管':    { checkKeys: ['sub_cj_next_prepare_6'], keywords: ['PPR'] },
  '空开漏保':    { checkKeys: ['sub_cj_next_prepare_7'], keywords: ['空开'] },
  '86暗盒':     { checkKeys: ['sub_cj_next_prepare_8'], keywords: ['暗盒'] },
  '防水涂料':    { checkKeys: ['sub_sd_next_prepare_2', 'sub_fc_next_prepare_2'], keywords: ['防水涂料'] },
  '地漏':       { checkKeys: ['sub_sd_next_prepare_4'], keywords: ['地漏'] },
  '角阀':       { checkKeys: ['sub_fs_next_prepare_5'], keywords: ['角阀'] },
  '阳角线':     { checkKeys: ['sub_fs_next_prepare_4'], keywords: ['阳角线'] },
  '开关插座面板': { checkKeys: [], keywords: ['开关插座'] },
  '灯具':       { checkKeys: [], keywords: ['灯具'] },
  '马桶':       { checkKeys: [], keywords: ['马桶'] },
  '花洒':       { checkKeys: [], keywords: ['花洒'] },
  '浴霸':       { checkKeys: [], keywords: ['浴霸'] },
  '冰箱':       { checkKeys: [], keywords: ['厨房电器'] },
  '油烟机灶具':  { checkKeys: [], keywords: ['厨房电器'] },
  '洗碗机':     { checkKeys: [], keywords: ['厨房电器'] },
  '烤箱/蒸箱':  { checkKeys: [], keywords: ['厨房电器'] },
  '垃圾处理器':  { checkKeys: [], keywords: ['厨房电器'] },
  '微波炉':     { checkKeys: [], keywords: ['厨房电器'] },
  '净水器':     { checkKeys: [], keywords: ['厨房电器'] }
};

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
    pickedMap: {}, // 类别 → 已定商品下标
    expanded: {},  // 类别展开态（商品推荐列表）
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
      var picked = wx.getStorageSync('shopping_picked') || {};

      this.setData({
        stageGroups: this._buildStageGroups(subStatus, checked, picked),
        roomGroups: this._buildRoomGroups(checked, picked),
        stats: shoppingData.getStats(),
        checkedCount: checked.length,
        pickedMap: picked
      });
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

    _buildStageGroups: function (subStatus, checked, picked) {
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
            checked: checked.indexOf(c.name) !== -1,
            picked: picked[c.name] !== undefined ? picked[c.name] : -1,
            goods: that._goodsView(c.goods),
            firstGoods: c.goods[0] || null
          });
        });
        var rooms = roomOrder.map(function (r) { return { room: r, categories: roomMap[r] }; });
        groups.push({
          stage: stage,
          status: that._stageStatus(stage, subStatus),
          rooms: rooms,
          total: cats.reduce(function (s, c) { return s + c.goods.length; }, 0)
        });
      }
      return groups;
    },

    _buildRoomGroups: function (checked, picked) {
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
            checked: checked.indexOf(c.name) !== -1,
            picked: picked[c.name] !== undefined ? picked[c.name] : -1,
            goods: that._goodsView(c.goods),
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

    _goodsView: function (goods) {
      return goods.map(function (g, i) {
        return {
          idx: i,
          name: g.name,
          nameShort: g.name.length > 28 ? g.name.slice(0, 28) + '…' : g.name,
          price: g.price,
          commission: g.commission,
          url: g.url
        };
      });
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

    // 类别勾选：标记该类材料已买齐（资产视角）
    // 待办互通：同步勾掉对应子阶段的「购买材料」虚拟待办（checkKey 匹配）
    onToggleChecked: function (e) {
      var cat = e.currentTarget.dataset.cat;
      var checked = wx.getStorageSync('shopping_checked') || [];
      var idx = checked.indexOf(cat);
      var syncing = [];
      if (idx === -1) {
        checked.push(cat);
        // 同步待办：把该类别对应的 next_prepare 虚拟项勾掉
        var mapping = CAT_TODO_MAP[cat];
        if (mapping && mapping.checkKeys.length) {
          var checkStatus = wx.getStorageSync('todoCheckStatus') || {};
          mapping.checkKeys.forEach(function (key) {
            if (!checkStatus[key]) {
              checkStatus[key] = true;
              syncing.push(key);
            }
          });
          if (syncing.length) {
            wx.setStorageSync('todoCheckStatus', checkStatus);
            getApp().pushAllToCloud();
          }
        }
        wx.showToast({ title: syncing.length ? '已买齐·待办同步' : '已标记买齐', icon: 'success', duration: 900 });
      } else {
        checked.splice(idx, 1);
      }
      wx.setStorageSync('shopping_checked', checked);
      this._refresh();
      this.triggerEvent('checkedchange', { checkedCount: checked.length });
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
