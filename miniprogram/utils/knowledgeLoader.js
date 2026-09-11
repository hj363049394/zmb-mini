/**
 * 知识库数据加载器 · 多源归一化
 * 从 list.js 提取，供首页目录树与列表页共用
 * dataSource: 'checklist' | 'knowledgeBase' | 'subStageDetails' | 'softFurnishing'
 */
var checklistData = require('../data/checklist.js');
var knowledgeBaseData = require('../data/knowledgeBase.js');
var subStageDetails = require('../data/subStageDetails.js');
var softFurnishingData = require('../data/softFurnishing.js');

/**
 * 按分类元数据加载知识点列表（多源归一化）
 * @param {Object} meta - knowledgeCategories 中的分类对象
 * @returns {Array} items - [{id,title,summary,priority,trade,source,categoryId,subId,spaceId,spaceName}]
 */
function loadItems(meta) {
  var items = [];
  if (meta.dataSource === 'checklist') {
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
    for (var subId in subStageDetails) {
      if (subStageDetails.hasOwnProperty(subId)) {
        var sub = subStageDetails[subId];
        var tradeName = sub.trade || '施工';
        var todoCount = (sub.what_to_do || []).length;
        var checkCount = (sub.how_to_check || []).length;
        items.push({
          id: subId,
          title: tradeName,
          summary: todoCount + '项施工要点 · ' + checkCount + '项验收标准',
          source: 'subStageDetails',
          subId: subId
        });
      }
    }
  } else if (meta.dataSource === 'softFurnishing') {
    var cats = softFurnishingData.categories || [];
    cats.forEach(function (spaceCat) {
      (spaceCat.items || []).forEach(function (it) {
        items.push({
          id: it.id,
          title: it.name,
          summary: it.reason || it.recommend || '',
          priority: it.priority,
          source: 'softFurnishing',
          spaceId: spaceCat.id,
          spaceName: spaceCat.name
        });
      });
    });
  }
  return items;
}

module.exports = {
  loadItems: loadItems
};
