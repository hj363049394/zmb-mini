var knowledgeCategories = require('../../data/knowledgeCategories.js');

Page({
  data: {
    categories: [],
    totalCount: 0
  },

  onLoad: function () {
    var total = 0;
    var list = knowledgeCategories.map(function (cat) {
      total += cat.count;
      return {
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        count: cat.count,
        desc: cat.desc,
        color: cat.color,
        dataSource: cat.dataSource
      };
    });
    this.setData({ categories: list, totalCount: total });
  },

  // 点击某分类，跳转到该分类的知识点列表页
  goToCategory: function (e) {
    var categoryId = e.currentTarget.dataset.id;
    var categoryName = e.currentTarget.dataset.name;
    wx.navigateTo({
      url: '/pages/knowledge/list?categoryId=' + categoryId + '&name=' + encodeURIComponent(categoryName)
    });
  },

  onShareAppMessage: function () {
    return {
      title: '「装明白」装修知识库，18大类装修知识',
      path: '/pages/knowledge/index'
    };
  }
});
