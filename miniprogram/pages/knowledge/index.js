var knowledgeCategories = require('../../data/knowledgeCategories.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');
var favorite = require('../../utils/favorite.js');
var downloadConfig = require('../../config/download.js');

Page({
  data: {
    // 分组数据
    groups: [],
    totalPoints: 0,
    totalCategories: 18,
    totalProducts: 0,
    // 顶部搜索
    keyword: '',
    // 收藏数量（角标）
    favCount: 0,
    // 下载功能状态
    downloadComingSoon: !!downloadConfig.DOWNLOAD_COMING_SOON,
    // 全知识库合集已购状态（onShow 异步查询）
    allPurchased: false,
    allPurchasedUnlockType: null,
    allPurchasedTransactionId: ''
  },

  onLoad: function () {
    this.buildGroups();
    this.checkAllPurchaseStatus();
  },

  onShow: function () {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: -1 });
    }
    // 刷新收藏角标（本地即时）+ 云端同步（异步刷新角标）
    this.setData({ favCount: favorite.count() });
    var self = this;
    favorite.syncFromCloud().then(function (changed) {
      if (changed) self.setData({ favCount: favorite.count() });
    });
    // 刷新合集已购状态（面板支付完成后返回场景）
    this.checkAllPurchaseStatus();
  },

  // 查询全知识库合集已购状态
  checkAllPurchaseStatus: function () {
    if (this.data.downloadComingSoon) return;
    var app = getApp();
    if (app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction('checkPurchase', { productId: 'knowledge_all' }).then(function (res) {
      if (res && res.success && res.purchased) {
        self.setData({
          allPurchased: true,
          allPurchasedUnlockType: res.unlockType,
          allPurchasedTransactionId: (res.record && res.record.transactionId) || ''
        });
      } else {
        self.setData({ allPurchased: false, allPurchasedUnlockType: null, allPurchasedTransactionId: '' });
      }
    }).catch(function (err) {
      console.warn('[knowledge-index] 查询合集购买状态失败:', err);
    });
  },

  // 构建3组分类数据
  buildGroups: function () {
    // 分组规则：
    // 施工实战（1,17）：工种验收 + 施工流程
    // 通用知识（2-12,15）：标准/合同/预算/材料/工期/设计/风格/环境/老房/智能/必买
    // 进阶专题（13,14,16,18）：去家务化/翻车避坑/家庭结构/软装
    var groupConfig = [
      {
        id: 'practice',
        title: '施工实战',
        subtitle: '盯现场 · 抓验收',
        ids: [1, 17]
      },
      {
        id: 'common',
        title: '通用知识',
        subtitle: '懂标准 · 防踩坑',
        ids: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15]
      },
      {
        id: 'advanced',
        title: '进阶专题',
        subtitle: '提品质 · 省心力',
        ids: [13, 14, 16, 18]
      }
    ];

    var total = 0;
    var groups = groupConfig.map(function (g) {
      var cats = g.ids.map(function (cid) {
        var found = null;
        for (var i = 0; i < knowledgeCategories.length; i++) {
          if (knowledgeCategories[i].id === cid) {
            found = knowledgeCategories[i];
            break;
          }
        }
        if (!found) return null;
        total += found.count;
        return {
          id: found.id,
          name: found.name,
          icon: found.icon,
          count: found.count,
          desc: found.desc,
          color: found.color,
          // 编号 01/02 ... 18
          no: String(found.id).padStart ? String(found.id).padStart(2, '0') : (found.id < 10 ? '0' + found.id : '' + found.id)
        };
      }).filter(function (c) { return c !== null; });
      return {
        id: g.id,
        title: g.title,
        subtitle: g.subtitle,
        cats: cats
      };
    });

    this.setData({ groups: groups, totalPoints: total, totalProducts: knowledgeProducts.length });
  },

  // 点击分类 → 进入该分类知识点列表
  goToCategory: function (e) {
    var id = e.currentTarget.dataset.id;
    var name = e.currentTarget.dataset.name;
    wx.navigateTo({
      url: '/pages/knowledge/list?categoryId=' + id + '&name=' + encodeURIComponent(name)
    });
  },

  // 搜索（简化版：跳转列表页带关键词，由列表页过滤；此处仅占位提示）
  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value });
  },

  onSearchConfirm: function () {
    if (!this.data.keyword.trim()) return;
    wx.navigateTo({
      url: '/pages/knowledge/list?keyword=' + encodeURIComponent(this.data.keyword.trim())
    });
  },

  // 我的下载
  goToMyDownloads: function () {
    wx.navigateTo({ url: '/pages/knowledge/my-downloads/index' });
  },

  // 我的知识库收藏
  goToFavorites: function () {
    wx.navigateTo({ url: '/pages/knowledge/favorites/index' });
  },

  // 全量合集下载
  onDownloadAll: function () {
    // 下载功能即将开放时不响应点击（不弹面板、不显示提示）
    if (this.data.downloadComingSoon) return;
    var panel = this.selectComponent('#downloadPanel');
    if (panel) {
      var allProduct = knowledgeProducts.getProductByCategory(0);
      panel.setData({
        productId: allProduct.id,
        productName: allProduct.name,
        categoryId: 0
      });
      // 传入已购状态，面板直接渲染正确状态（避免闪现付费界面）
      panel.show({
        purchased: this.data.allPurchased,
        unlockType: this.data.allPurchasedUnlockType,
        transactionId: this.data.allPurchasedTransactionId
      });
    }
  },

  // 面板内支付成功后刷新合集按钮状态
  onPanelPurchased: function () {
    this.checkAllPurchaseStatus();
  },

  onShareAppMessage: function () {
    return {
      title: '「装明白」装修知识库 · 做装修里的明白人',
      path: '/pages/knowledge/index'
    };
  },

  onShareTimeline: function () {
    return { title: '「装明白」装修知识库 · 18大类' + this.data.totalPoints + '个知识点', query: '' };
  }
});
