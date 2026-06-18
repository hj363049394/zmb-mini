Page({
  data: {
    totalBudget: '',
    categoryBudgets: [],
    categoryExpenses: [],
    budgetTemplates: {
      rough: { name: '毛坯房', range: '15-30万', total: 200000, categories: [
        { name: '主材', amount: 80000 }, { name: '辅材', amount: 20000 },
        { name: '人工', amount: 60000 }, { name: '其他', amount: 40000 }
      ]},
      second: { name: '二手房', range: '10-25万', total: 150000, categories: [
        { name: '主材', amount: 60000 }, { name: '辅材', amount: 15000 },
        { name: '人工', amount: 50000 }, { name: '其他', amount: 25000 }
      ]},
      partial: { name: '局部装修', range: '3-8万', total: 50000, categories: [
        { name: '主材', amount: 20000 }, { name: '辅材', amount: 5000 },
        { name: '人工', amount: 15000 }, { name: '成品保护', amount: 3000 },
        { name: '局部拆除', amount: 4000 }, { name: '其他', amount: 3000 }
      ]},
      luxury: { name: '精装房', range: '5-15万', total: 100000, categories: [
        { name: '家具', amount: 35000 }, { name: '软装', amount: 20000 },
        { name: '家电', amount: 25000 }, { name: '智能家居', amount: 8000 },
        { name: '人工', amount: 7000 }, { name: '其他', amount: 5000 }
      ]}
    },
    decorationType: 'rough',
    templateName: '',
    templateRange: ''
  },

  onLoad: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var template = this.data.budgetTemplates[type];
    var typePrefix = type;

    // 加载已保存的预算数据
    var savedBudget = wx.getStorageSync(typePrefix + '_budgetData');

    // 加载已花费数据
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var categoryExpenses = {};
    for (var i = 0; i < records.length; i++) {
      var cat = records[i].category || '其他';
      categoryExpenses[cat] = (categoryExpenses[cat] || 0) + (records[i].amount || 0);
    }

    var categories, totalBudget;
    if (savedBudget && savedBudget.totalBudget) {
      totalBudget = savedBudget.totalBudget;
      categories = savedBudget.categories || template.categories;
    } else {
      totalBudget = template.total;
      categories = template.categories;
    }

    // 为每个分类添加已花费金额
    var categoryBudgets = categories.map(function(cat) {
      var spent = categoryExpenses[cat.name] || 0;
      var percent = cat.amount > 0 ? Math.min(100, Math.round(spent / cat.amount * 100)) : 0;
      return {
        name: cat.name,
        amount: cat.amount,
        spent: spent,
        percent: percent,
        overBudget: spent > cat.amount
      };
    });

    var totalSpent = 0;
    for (var key in categoryExpenses) {
      totalSpent += categoryExpenses[key];
    }
    var totalPercent = totalBudget > 0 ? Math.min(100, Math.round(totalSpent / totalBudget * 100)) : 0;

    this.setData({
      decorationType: type,
      templateName: template.name,
      templateRange: template.range,
      totalBudget: totalBudget,
      categoryBudgets: categoryBudgets,
      totalSpent: totalSpent,
      totalPercent: totalPercent,
      totalOverBudget: totalSpent > totalBudget
    });
  },

  onTotalBudgetInput: function(e) {
    this.setData({ totalBudget: Number(e.detail.value) || 0 });
  },

  onCategoryBudgetInput: function(e) {
    var index = e.currentTarget.dataset.index;
    var value = Number(e.detail.value) || 0;
    var budgets = this.data.categoryBudgets;
    budgets[index].amount = value;
    budgets[index].percent = value > 0 ? Math.min(100, Math.round(budgets[index].spent / value * 100)) : 0;
    budgets[index].overBudget = budgets[index].spent > value;
    this.setData({ categoryBudgets: budgets });
  },

  applyTemplate: function() {
    var template = this.data.budgetTemplates[this.data.decorationType];
    var categoryBudgets = template.categories.map(function(cat) {
      return { name: cat.name, amount: cat.amount, spent: 0, percent: 0, overBudget: false };
    });
    this.setData({
      totalBudget: template.total,
      categoryBudgets: categoryBudgets
    });
    wx.showToast({ title: '已应用模板', icon: 'success' });
  },

  saveBudget: function() {
    var typePrefix = this.data.decorationType;
    var categories = this.data.categoryBudgets.map(function(cat) {
      return { name: cat.name, amount: cat.amount };
    });
    var budgetData = {
      totalBudget: this.data.totalBudget,
      categories: categories
    };
    wx.setStorageSync(typePrefix + '_budgetData', budgetData);
    getApp().pushAllToCloud();
    wx.showToast({ title: '保存成功', icon: 'success' });
    setTimeout(function() { wx.navigateBack(); }, 1500);
  }
});
