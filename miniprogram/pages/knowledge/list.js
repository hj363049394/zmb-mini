var knowledgeCategories = require('../../data/knowledgeCategories.js');
var knowledgeBaseData = require('../../data/knowledgeBase.js');
var checklistData = require('../../data/checklist.js');
var subStageDetails = require('../../data/subStageDetails.js');
var softFurnishingData = require('../../data/softFurnishing.js');
var knowledgeProducts = require('../../data/knowledgeProducts.js');

Page({
  data: {
    categoryId: 0,
    categoryName: '',
    categoryIcon: '',
    categoryColor: '#ff6b35',
    dataSource: '',
    items: [],
    // 下载商品
    product: null
  },

  onLoad: function (options) {
    var categoryId = parseInt(options.categoryId, 10) || 0;
    var categoryName = options.name ? decodeURIComponent(options.name) : '';

    // 查找分类元数据
    var meta = null;
    for (var i = 0; i < knowledgeCategories.length; i++) {
      if (knowledgeCategories[i].id === categoryId) {
        meta = knowledgeCategories[i];
        break;
      }
    }
    if (!meta) {
      wx.showToast({ title: '分类不存在', icon: 'none' });
      return;
    }

    // 查找下载商品
    var product = knowledgeProducts.getProductByCategory(categoryId);

    // 根据数据源加载知识点列表
    var items = this.loadItems(meta);

    this.setData({
      categoryId: categoryId,
      categoryName: meta.name,
      categoryIcon: meta.icon,
      categoryColor: meta.color,
      dataSource: meta.dataSource,
      items: items,
      product: product
    });

    wx.setNavigationBarTitle({ title: meta.name });
  },

  // 根据数据源归一化加载知识点列表
  loadItems: function (meta) {
    var items = [];
    if (meta.dataSource === 'checklist') {
      // ①工种验收标准：遍历24工种
      for (var trade in checklistData) {
        if (checklistData.hasOwnProperty(trade)) {
          var tradeItems = checklistData[trade].items || [];
          tradeItems.forEach(function (it) {
            items.push({
              id: it.id,
              title: it.name,
              summary: it.common_problem || it.desc || '',
              priority: it.priority,
              trade: trade,
              source: 'checklist'
            });
          });
        }
      }
    } else if (meta.dataSource === 'knowledgeBase') {
      // ②-⑯大类
      var key = 'cat_' + meta.id;
      var catData = knowledgeBaseData[key];
      if (catData && catData.items) {
        catData.items.forEach(function (it) {
          items.push({
            id: it.id,
            title: it.title,
            summary: it.summary || '',
            source: 'knowledgeBase',
            categoryId: meta.id
          });
        });
      }
    } else if (meta.dataSource === 'subStageDetails') {
      // ⑰施工流程与验收：按子阶段聚合
      for (var subId in subStageDetails) {
        if (subStageDetails.hasOwnProperty(subId)) {
          var sub = subStageDetails[subId];
          var tradeName = sub.trade || '施工';
          var todoCount = (sub.what_to_do || []).length;
          var checkCount = (sub.how_to_check || []).length;
          items.push({
            id: subId,
            title: tradeName + '（' + todoCount + '项施工+' + checkCount + '项验收）',
            summary: (sub.what_to_do || []).slice(0, 1).join('') || '',
            source: 'subStageDetails',
            subId: subId
          });
        }
      }
    } else if (meta.dataSource === 'softFurnishing') {
      // ⑱软装采购清单：按空间+物品
      var cats = softFurnishingData.categories || [];
      cats.forEach(function (spaceCat) {
        (spaceCat.items || []).forEach(function (it) {
          items.push({
            id: it.id,
            title: '[' + spaceCat.name + '] ' + it.name,
            summary: it.reason || it.recommend || '',
            priority: it.priority,
            source: 'softFurnishing',
            spaceId: spaceCat.id
          });
        });
      });
    }
    return items;
  },

  // 点击知识点，跳转到详情页
  goToDetail: function (e) {
    var id = e.currentTarget.dataset.id;
    var source = e.currentTarget.dataset.source;
    var trade = e.currentTarget.dataset.trade || '';
    var categoryId = this.data.categoryId;
    var subId = e.currentTarget.dataset.subid || '';
    var spaceId = e.currentTarget.dataset.spaceid || '';

    var url = '/pages/knowledge/detail?source=' + source + '&id=' + encodeURIComponent(id);
    if (trade) url += '&trade=' + encodeURIComponent(trade);
    if (categoryId) url += '&categoryId=' + categoryId;
    if (subId) url += '&subId=' + encodeURIComponent(subId);
    if (spaceId) url += '&spaceId=' + encodeURIComponent(spaceId);
    wx.navigateTo({ url: url });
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

  onShareAppMessage: function () {
    return {
      title: '「装明白」' + this.data.categoryName + '知识',
      path: '/pages/knowledge/index'
    };
  }
});
