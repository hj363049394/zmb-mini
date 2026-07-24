var checklistData = require('../../data/checklist.js');
var knowledgeBaseData = require('../../data/knowledgeBase.js');
var subStageDetails = require('../../data/subStageDetails.js');
var softFurnishingData = require('../../data/softFurnishing.js');
var knowledgeCategories = require('../../data/knowledgeCategories.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');

Page({
  data: {
    // 通用字段
    source: '',          // checklist | knowledgeBase | subStageDetails | softFurnishing
    title: '',
    priority: '',        // core/important/optional/must/recommend
    priorityLabel: '',
    // 各数据源详情内容（按区块组织，wxml按需渲染）
    sections: [],        // [{icon, label, content, type:'text'|'list'}]
    // 下载商品
    product: null,
    // 兼容原 checklist 详情字段（保留 item 对象，避免原 wxml 引用报错）
    item: {}
  },

  onLoad: function (options) {
    var source = options.source || 'checklist';
    var id = decodeURIComponent(options.id || '');
    var trade = options.trade ? decodeURIComponent(options.trade) : '';
    var categoryId = parseInt(options.categoryId, 10) || 0;
    var subId = options.subId ? decodeURIComponent(options.subId) : '';
    var spaceId = options.spaceId ? decodeURIComponent(options.spaceId) : '';

    var result = null;
    if (source === 'checklist') {
      result = this.loadChecklistItem(id, trade);
    } else if (source === 'knowledgeBase') {
      result = this.loadKnowledgeBaseItem(id, categoryId);
    } else if (source === 'subStageDetails') {
      result = this.loadSubStageItem(subId);
    } else if (source === 'softFurnishing') {
      result = this.loadSoftFurnishingItem(id, spaceId);
    }

    if (!result) {
      wx.showToast({ title: '内容不存在', icon: 'none' });
      return;
    }

    // 查找下载商品（按 categoryId）
    var product = null;
    if (categoryId) {
      product = knowledgeProducts.getProductByCategory(categoryId);
    } else if (source === 'checklist') {
      product = knowledgeProducts.getProductByCategory(1);
    }

    // 设置导航栏标题
    if (result.title) {
      wx.setNavigationBarTitle({ title: result.title });
    }

    this.setData({
      source: source,
      title: result.title || '',
      priority: result.priority || '',
      priorityLabel: this.formatPriority(result.priority),
      sections: result.sections || [],
      product: product,
      // 兼容原 checklist 详情字段
      item: result.legacyItem || {}
    });
  },

  // 优先级文案
  formatPriority: function (priority) {
    var map = {
      core: '核心必检',
      important: '重要',
      optional: '可选',
      must: '入住必备',
      recommend: '强烈推荐'
    };
    return map[priority] || '';
  },

  // 加载 checklist 验收项详情
  loadChecklistItem: function (id, trade) {
    if (!trade || !checklistData[trade]) return null;
    var items = checklistData[trade].items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        var it = items[i];
        var sections = [];
        if (it.common_problem) {
          sections.push({ icon: '⚠️', label: '常见问题', content: it.common_problem, type: 'text' });
        }
        if (it.inspect_method) {
          sections.push({ icon: '🔍', label: '验收方法', content: it.inspect_method, type: 'text' });
        }
        if (it.priority === 'core' && it.why_core) {
          sections.push({ icon: '🔴', label: '为什么是核心项', content: it.why_core, type: 'text', highlight: true });
        }
        // 兼容原 wxml 字段
        var legacyItem = {
          id: it.id,
          title: it.name,
          priority: it.priority,
          common_problem: it.common_problem,
          inspect_method: it.inspect_method,
          why_core: it.why_core
        };
        return {
          title: it.name,
          priority: it.priority,
          sections: sections,
          legacyItem: legacyItem
        };
      }
    }
    return null;
  },

  // 加载 knowledgeBase 知识点详情
  loadKnowledgeBaseItem: function (id, categoryId) {
    var key = 'cat_' + categoryId;
    var catData = knowledgeBaseData[key];
    if (!catData || !catData.items) return null;
    for (var i = 0; i < catData.items.length; i++) {
      var it = catData.items[i];
      if (it.id === id) {
        var sections = [];
        if (it.problem) {
          sections.push({ icon: '⚠️', label: '常见问题', content: it.problem, type: 'text' });
        }
        if (it.solution) {
          sections.push({ icon: '✅', label: '正确做法', content: it.solution, type: 'text' });
        }
        if (it.tips && it.tips.length > 0) {
          sections.push({ icon: '🛠️', label: '避坑要点', content: it.tips, type: 'list' });
        }
        if (it.standard) {
          sections.push({ icon: '📏', label: '相关标准', content: it.standard, type: 'text', highlight: true });
        }
        return {
          title: it.title,
          priority: '',
          sections: sections
        };
      }
    }
    return null;
  },

  // 加载 subStageDetails 子阶段详情
  loadSubStageItem: function (subId) {
    if (!subId || !subStageDetails[subId]) return null;
    var sub = subStageDetails[subId];
    var sections = [];
    if (sub.what_to_do && sub.what_to_do.length > 0) {
      sections.push({ icon: '🔨', label: '施工要点（做什么）', content: sub.what_to_do, type: 'list' });
    }
    if (sub.how_to_check && sub.how_to_check.length > 0) {
      sections.push({ icon: '🔍', label: '验收标准（怎么验收）', content: sub.how_to_check, type: 'list' });
    }
    if (sub.next_prepare && sub.next_prepare.length > 0) {
      var nextList = sub.next_prepare.map(function (np) {
        return typeof np === 'string' ? np : np.text;
      });
      sections.push({ icon: '📋', label: '下一步准备', content: nextList, type: 'list' });
    }
    return {
      title: sub.trade || '施工阶段',
      priority: '',
      sections: sections
    };
  },

  // 加载 softFurnishing 软装物品详情
  loadSoftFurnishingItem: function (id, spaceId) {
    var cats = softFurnishingData.categories || [];
    for (var i = 0; i < cats.length; i++) {
      if (spaceId && cats[i].id !== spaceId) continue;
      var items = cats[i].items || [];
      for (var j = 0; j < items.length; j++) {
        if (items[j].id === id) {
          var it = items[j];
          var sections = [];
          if (it.recommend) {
            sections.push({ icon: '💡', label: '选购建议', content: it.recommend, type: 'text' });
          }
          if (it.reason) {
            sections.push({ icon: '📖', label: '为什么这么选', content: it.reason, type: 'text' });
          }
          return {
            title: '[' + cats[i].name + '] ' + it.name,
            priority: it.priority,
            sections: sections
          };
        }
      }
    }
    return null;
  },

  // 显示下载面板
  onDownload: function () {
    var panel = this.selectComponent('#downloadPanel');
    if (panel && this.data.product) {
      panel.setData({
        productId: this.data.product.id,
        productName: this.data.product.name,
        categoryId: this.data.product.categoryId
      });
      panel.show();
    }
  },

  // 分享给朋友
  onShareAppMessage: function () {
    return {
      title: '「装明白」装修知识库：' + (this.data.title || '避坑知识'),
      path: '/pages/knowledge/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function () {
    return {
      title: '「装明白」装修知识库，帮你避开装修坑',
      query: ''
    };
  }
});
