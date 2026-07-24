var favorite = require('../../../utils/favorite.js');
var knowledgeCategories = require('../../../data/knowledgeCategories.js');

Page({
  data: {
    groups: [],          // [{categoryName, categoryId, items:[{key,source,id,title,archiveNo,collectedAt,collectedLabel,no}]}]
    totalCount: 0,
    // 分类元数据映射，用于取图标和颜色
    catMetaMap: {}
  },

  onLoad: function () {
    this.buildCatMetaMap();
    // 清理历史 tip_ 逐条收藏记录（该功能已废弃）
    var cleaned = favorite.cleanupTipRecords();
    this.loadData();
    if (cleaned > 0) {
      wx.showToast({ title: '已清理' + cleaned + '条过期收藏', icon: 'none', duration: 2000 });
    }
  },

  onShow: function () {
    // 从详情页取消收藏后返回需刷新
    // 先用本地数据即时渲染，再异步从云端同步
    this.loadData();
    var self = this;
    favorite.syncFromCloud().then(function (changed) {
      if (changed) self.loadData();
    });
  },

  // 构建分类元数据映射 {id: {icon, color}}
  buildCatMetaMap: function () {
    var map = {};
    knowledgeCategories.forEach(function (c) {
      map[c.id] = { icon: c.icon, color: c.color, name: c.name };
    });
    this.setData({ catMetaMap: map });
  },

  loadData: function () {
    var catMetaMap = this.data.catMetaMap;
    var rawGroups = favorite.getGroupedByCategory();
    var totalCount = 0;

    // 补充分类图标/颜色 + 序号 + 时间标签
    var groups = rawGroups.map(function (g) {
      var meta = catMetaMap[g.categoryId] || {};
      var items = g.items.map(function (it, idx) {
        totalCount++;
        return {
          key: it.key,
          source: it.source,
          id: it.id,
          title: it.title,
          archiveNo: it.archiveNo,
          collectedAt: it.collectedAt,
          collectedLabel: formatTime(it.collectedAt),
          no: String(idx + 1).padStart ? String(idx + 1).padStart(2, '0') : (idx + 1 < 10 ? '0' + (idx + 1) : '' + (idx + 1))
        };
      });
      return {
        categoryName: g.categoryName,
        categoryId: g.categoryId,
        icon: meta.icon || '📁',
        color: meta.color || '#6B7280',
        items: items
      };
    });

    this.setData({ groups: groups, totalCount: totalCount });
    wx.setNavigationBarTitle({ title: '我的知识库收藏' });
  },

  // 跳转详情
  goToDetail: function (e) {
    var ds = e.currentTarget.dataset;
    // source 合法性校验，防止历史脏数据导致跳转空白页
    var validSources = ['checklist', 'knowledgeBase', 'subStageDetails', 'softFurnishing'];
    if (validSources.indexOf(ds.source) === -1) {
      wx.showToast({ title: '该收藏已失效，正在清理', icon: 'none' });
      var self = this;
      favorite.remove(ds.source, ds.id);
      setTimeout(function () { self.loadData(); }, 500);
      return;
    }
    var url = '/pages/knowledge/detail?source=' + ds.source + '&id=' + encodeURIComponent(ds.id);
    if (ds.categoryid) url += '&categoryId=' + ds.categoryid;
    wx.navigateTo({ url: url });
  },

  // 取消收藏
  removeFavorite: function (e) {
    var ds = e.currentTarget.dataset;
    var self = this;
    wx.showModal({
      title: '取消收藏',
      content: '确定取消收藏「' + ds.title + '」？',
      confirmColor: '#D62828',
      success: function (res) {
        if (res.confirm) {
          favorite.remove(ds.source, ds.id);
          self.loadData();
          wx.showToast({ title: '已取消收藏', icon: 'none' });
        }
      }
    });
  },

  // 跳转知识库首页
  goToKnowledge: function () {
    wx.navigateTo({ url: '/pages/knowledge/index' });
  },

  onShareAppMessage: function () {
    return {
      title: '「装明白」我的装修收藏',
      path: '/pages/knowledge/index'
    };
  }
});

// 格式化时间戳为 YYYY-MM-DD
function formatTime(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  m = m < 10 ? '0' + m : '' + m;
  day = day < 10 ? '0' + day : '' + day;
  return y + '-' + m + '-' + day;
}
