var checklistData = require('../../data/checklist.js');
var knowledgeBaseData = require('../../data/knowledgeBase.js');
var subStageDetails = require('../../data/subStageDetails.js');
var softFurnishingData = require('../../data/softFurnishing.js');
var knowledgeCategories = require('../../data/knowledgeCategories.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');
var favorite = require('../../utils/favorite.js');

Page({
  data: {
    source: '',
    id: '',
    title: '',
    archiveNo: '',          // 档案编号 KB-2.3
    categoryName: '',        // 面包屑
    categoryId: 0,
    priority: '',
    priorityLabel: '',
    priorityColor: '',
    // 区块（支持折叠）
    sections: [],            // [{key, icon, label, type, content, expanded}]
    // 避坑要点速查（原自检清单改造：每条可独立收藏）
    tipsList: [],            // [{key, text, isFavorited}]
    // 整条知识点收藏
    isFavorited: false,
    // 下载商品
    product: null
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
      result = this.loadChecklistItem(id, trade, categoryId);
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

    var product = null;
    if (categoryId) {
      product = knowledgeProducts.getProductByCategory(categoryId);
    } else if (source === 'checklist') {
      product = knowledgeProducts.getProductByCategory(1);
    }

    if (result.title) {
      wx.setNavigationBarTitle({ title: result.title.length > 12 ? result.title.substring(0, 12) + '…' : result.title });
    }

    // 读取收藏状态
    var favored = favorite.isFavorited(source, id);

    // 构建避坑要点速查列表（每条可独立收藏）
    var tipsList = this.buildTipsList(result.tips || [], source, id);
    // 填充知识点标题（用于收藏时的上下文）
    var self = this;
    tipsList.forEach(function (t) { t.knowledgeTitle = result.title || ''; });

    this.setData({
      source: source,
      id: id,
      title: result.title || '',
      archiveNo: result.archiveNo || '',
      categoryName: result.categoryName || '',
      categoryId: categoryId,
      priority: result.priority || '',
      priorityLabel: this.formatPriority(result.priority),
      priorityColor: this.formatPriorityColor(result.priority),
      sections: result.sections || [],
      tipsList: tipsList,
      isFavorited: favored,
      product: product
    });
  },

  // 从收藏列表返回时刷新状态
  onShow: function () {
    if (this.data.source && this.data.id) {
      var self = this;
      var tipsList = this.data.tipsList.map(function (t) {
        t.isFavorited = favorite.isFavorited('tip', t.key);
        t.knowledgeTitle = self.data.title;
        return t;
      });
      this.setData({
        isFavorited: favorite.isFavorited(this.data.source, this.data.id),
        tipsList: tipsList
      });
    }
  },

  // 构建避坑要点速查列表
  // 每条要点生成独立收藏 key：tip_{知识点id}_{序号}
  buildTipsList: function (tips, source, knowledgeId) {
    if (!tips || tips.length === 0) return [];
    var favKeys = favorite.getFavoritedKeys();
    return tips.map(function (tip, idx) {
      var tipKey = knowledgeId + '_' + (idx + 1);
      var favKey = 'tip_' + tipKey;
      return {
        key: tipKey,              // 简短 key（用于 wxml data）
        favKey: favKey,           // 完整收藏 key
        text: tip,
        isFavorited: !!favKeys[favKey],
        knowledgeId: knowledgeId,
        knowledgeTitle: ''        // 后续 setData 时填充
      };
    });
  },

  formatPriority: function (priority) {
    var map = { core: '核心必读', important: '重要', optional: '可选', must: '入住必备', recommend: '强烈推荐' };
    return map[priority] || '';
  },

  formatPriorityColor: function (priority) {
    var map = { core: '#D62828', important: '#E85D04', optional: '#6B7280', must: '#1D3557', recommend: '#2D6A4F' };
    return map[priority] || '#6B7280';
  },

  // 生成档案编号
  makeArchiveNo: function (prefix, categoryId, seq) {
    return prefix + '-' + categoryId + '.' + (seq || 1);
  },

  // ===== checklist 验收项 =====
  loadChecklistItem: function (id, trade, categoryId) {
    if (!trade || !checklistData[trade]) return null;
    var items = checklistData[trade].items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        var it = items[i];
        var sections = [];
        if (it.desc) {
          sections.push({ key: 'summary', icon: '📌', label: '一句话看懂', type: 'text', content: it.desc, expanded: true, tone: 'neutral' });
        }
        if (it.common_problem) {
          sections.push({ key: 'problem', icon: '⚠️', label: '常见问题', type: 'text', content: it.common_problem, expanded: true, tone: 'danger' });
        }
        if (it.inspect_method) {
          sections.push({ key: 'inspect', icon: '🔍', label: '验收方法', type: 'text', content: it.inspect_method, expanded: false, tone: 'info' });
        }
        if (it.priority === 'core' && it.why_core) {
          sections.push({ key: 'why', icon: '🔴', label: '为什么是核心项', type: 'text', content: it.why_core, expanded: false, tone: 'danger' });
        }

        return {
          title: it.name,
          archiveNo: this.makeArchiveNo('KB', categoryId || 1, i + 1),
          categoryName: trade + '工种验收',
          priority: it.priority,
          sections: sections,
          tips: it.inspect_method ? ['已按上述方法完成验收'] : []
        };
      }
    }
    return null;
  },

  // ===== knowledgeBase 知识点 =====
  loadKnowledgeBaseItem: function (id, categoryId) {
    var key = 'cat_' + categoryId;
    var catData = knowledgeBaseData[key];
    if (!catData || !catData.items) return null;
    // 查找分类名
    var categoryName = '';
    var meta = null;
    for (var k = 0; k < knowledgeCategories.length; k++) {
      if (knowledgeCategories[k].id === categoryId) { meta = knowledgeCategories[k]; break; }
    }
    categoryName = meta ? meta.name : '';

    for (var i = 0; i < catData.items.length; i++) {
      var it = catData.items[i];
      if (it.id === id) {
        var sections = [];
        if (it.summary) {
          sections.push({ key: 'summary', icon: '📌', label: '一句话看懂', type: 'text', content: it.summary, expanded: true, tone: 'neutral' });
        }
        if (it.problem) {
          sections.push({ key: 'problem', icon: '⚠️', label: '常见问题', type: 'text', content: it.problem, expanded: true, tone: 'danger' });
        }
        if (it.solution) {
          sections.push({ key: 'solution', icon: '✅', label: '正确做法', type: 'text', content: it.solution, expanded: false, tone: 'success' });
        }
        if (it.tips && it.tips.length > 0) {
          sections.push({ key: 'tips', icon: '⚡', label: '避坑要点（' + it.tips.length + '条）', type: 'list', content: it.tips, expanded: false, tone: 'warning' });
        }
        if (it.standard) {
          sections.push({ key: 'standard', icon: '📏', label: '相关标准', type: 'text', content: it.standard, expanded: false, tone: 'accent' });
        }

        return {
          title: it.title,
          archiveNo: this.makeArchiveNo('KB', categoryId, i + 1),
          categoryName: categoryName,
          priority: '',
          sections: sections,
          tips: it.tips || []
        };
      }
    }
    return null;
  },

  // ===== subStageDetails 子阶段 =====
  loadSubStageItem: function (subId) {
    if (!subId || !subStageDetails[subId]) return null;
    var sub = subStageDetails[subId];
    var sections = [];
    if (sub.what_to_do && sub.what_to_do.length > 0) {
      sections.push({ key: 'todo', icon: '🔨', label: '施工要点（做什么）', type: 'list', content: sub.what_to_do, expanded: true, tone: 'info' });
    }
    if (sub.how_to_check && sub.how_to_check.length > 0) {
      sections.push({ key: 'check', icon: '🔍', label: '验收标准（怎么验收）', type: 'list', content: sub.how_to_check, expanded: false, tone: 'success' });
    }
    if (sub.next_prepare && sub.next_prepare.length > 0) {
      var nextList = sub.next_prepare.map(function (np) {
        return typeof np === 'string' ? np : np.text;
      });
      sections.push({ key: 'next', icon: '📋', label: '下一步准备', type: 'list', content: nextList, expanded: false, tone: 'warning' });
    }
    return {
      title: sub.trade || '施工阶段',
      archiveNo: subId,
      categoryName: '施工流程与验收',
      priority: '',
      sections: sections,
      tips: sub.how_to_check || []
    };
  },

  // ===== softFurnishing 软装物品 =====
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
            sections.push({ key: 'recommend', icon: '💡', label: '选购建议', type: 'text', content: it.recommend, expanded: true, tone: 'info' });
          }
          if (it.reason) {
            sections.push({ key: 'reason', icon: '📖', label: '为什么这么选', type: 'text', content: it.reason, expanded: false, tone: 'neutral' });
          }
          return {
            title: it.name,
            archiveNo: this.makeArchiveNo('SF', cats[i].id, j + 1),
            categoryName: cats[i].name,
            priority: it.priority,
            sections: sections
          };
        }
      }
    }
    return null;
  },

  // ===== 折叠面板切换 =====
  toggleSection: function (e) {
    var key = e.currentTarget.dataset.key;
    var sections = this.data.sections.map(function (s) {
      if (s.key === key) s.expanded = !s.expanded;
      return s;
    });
    this.setData({ sections: sections });
  },

  // ===== 整条知识点收藏切换 =====
  toggleFavorite: function () {
    var nowFavored = favorite.toggle({
      source: this.data.source,
      id: this.data.id,
      title: this.data.title,
      categoryId: this.data.categoryId,
      categoryName: this.data.categoryName,
      archiveNo: this.data.archiveNo
    });
    this.setData({ isFavorited: nowFavored });
    wx.showToast({
      title: nowFavored ? '已收藏，可在我的知识库收藏查看' : '已取消收藏',
      icon: 'none',
      duration: 1500
    });
  },

  // ===== 单条避坑要点收藏切换 =====
  toggleTipFavorite: function (e) {
    var idx = e.currentTarget.dataset.idx;
    var tip = this.data.tipsList[idx];
    if (!tip) return;
    var nowFavored = favorite.toggle({
      source: 'tip',
      id: tip.key,
      title: tip.text,
      categoryId: this.data.categoryId,
      categoryName: this.data.categoryName + ' · ' + this.data.title,
      archiveNo: this.data.archiveNo
    });
    // 局部更新该条状态
    var tipsList = this.data.tipsList;
    tipsList[idx].isFavorited = nowFavored;
    this.setData({ tipsList: tipsList });
    wx.showToast({
      title: nowFavored ? '已收藏该要点' : '已取消收藏',
      icon: 'none',
      duration: 1200
    });
  },

  // ===== 底部固定栏下载 =====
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

  // ===== 分享 =====
  onShareAppMessage: function () {
    return {
      title: '「装明白」' + (this.data.title || '装修知识'),
      path: '/pages/knowledge/index'
    };
  },

  onShareTimeline: function () {
    return { title: '「装明白」装修避坑手册', query: '' };
  }
});
