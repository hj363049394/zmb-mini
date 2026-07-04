var stagesData = require('../../data/stages.js');

Page({
  data: {
    totalBudget: '',
    stageGroups: [],   // [{name: '水电瓦工', icon: '🏗️', subStages: [{name: '拆改', budget: 0}, ...]}]
    totalSubBudget: 0,
    decorationType: 'rough'
  },

  onLoad: function () {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    // Build stage groups with sub-stages
    var stageGroups = stages.map(function (stage) {
      return {
        name: stage.name,
        icon: stage.icon,
        subStages: stage.sub_stages.map(function (sub) {
          return { name: sub.name, budget: 0 };
        })
      };
    });

    // Load saved budget data
    var savedBudget = wx.getStorageSync('budgetData');
    if (savedBudget && savedBudget.totalBudget) {
      this.setData({ totalBudget: savedBudget.totalBudget });
      if (savedBudget.stageBudgets) {
        // Fill in saved budgets
        stageGroups.forEach(function (group) {
          var stageBudgets = savedBudget.stageBudgets[group.name];
          if (stageBudgets) {
            group.subStages.forEach(function (sub) {
              if (stageBudgets[sub.name] !== undefined) {
                sub.budget = stageBudgets[sub.name];
              }
            });
          }
        });
      }
    }

    this.setData({
      decorationType: type,
      stageGroups: stageGroups
    });
    this.calcTotal();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  onTotalBudgetInput: function (e) {
    this.setData({ totalBudget: e.detail.value });
  },

  onSubBudgetInput: function (e) {
    var stageIdx = e.currentTarget.dataset.stage;
    var subIdx = e.currentTarget.dataset.sub;
    var value = Number(e.detail.value) || 0;
    var key = 'stageGroups[' + stageIdx + '].subStages[' + subIdx + '].budget';
    this.setData({ [key]: value });
    this.calcTotal();
  },

  calcTotal: function () {
    var total = 0;
    var groups = this.data.stageGroups;
    for (var i = 0; i < groups.length; i++) {
      for (var j = 0; j < groups[i].subStages.length; j++) {
        var val = groups[i].subStages[j].budget;
        if (val && Number(val) > 0) {
          total += Number(val);
        }
      }
    }
    this.setData({ totalSubBudget: total });
  },

  onSmartAllocate: function () {
    var totalBudget = Number(this.data.totalBudget);
    if (!totalBudget || totalBudget <= 0) {
      wx.showToast({ title: '请先输入总预算', icon: 'none' });
      return;
    }
    // Simple proportional allocation based on estimated days
    var stages = stagesData.getStages(this.data.decorationType);
    var totalDays = 0;
    stages.forEach(function (s) { totalDays += (s.estimatedDays || 30); });

    var groups = this.data.stageGroups;
    var remaining = totalBudget;
    for (var i = 0; i < groups.length; i++) {
      var stageDays = stages[i] ? (stages[i].estimatedDays || 30) : 30;
      var stageRatio = stageDays / totalDays;
      var stageTotal = Math.round(totalBudget * stageRatio);
      var subCount = groups[i].subStages.length;
      var perSub = Math.round(stageTotal / subCount);

      for (var j = 0; j < groups[i].subStages.length; j++) {
        var key = 'stageGroups[' + i + '].subStages[' + j + '].budget';
        if (j === subCount - 1) {
          this.setData({ [key]: stageTotal - perSub * (subCount - 1) });
        } else {
          this.setData({ [key]: perSub });
        }
      }
    }
    this.calcTotal();
    wx.showToast({ title: '已智能分配', icon: 'success' });
  },

  onSave: function () {
    var totalBudget = this.data.totalBudget;
    if (!totalBudget || Number(totalBudget) <= 0) {
      wx.showToast({ title: '请输入总预算', icon: 'none' });
      return;
    }

    // stageBudgets: { stage_id: { sub_stage_id: budget_number } }
    // stageDisplay: { stage_id: { name, icon, subs: { sub_stage_id: sub_name } } } 用于云函数端展示
    var stageBudgets = {};
    var stageDisplay = {};
    var groups = this.data.stageGroups;
    for (var i = 0; i < groups.length; i++) {
      var subBudgets = {};
      var subDisplay = {};
      var hasValue = false;
      for (var j = 0; j < groups[i].subStages.length; j++) {
        var val = groups[i].subStages[j].budget;
        subBudgets[groups[i].subStages[j].id] = (val && Number(val) > 0) ? Number(val) : 0;
        subDisplay[groups[i].subStages[j].id] = groups[i].subStages[j].name;
        if (val && Number(val) > 0) hasValue = true;
      }
      stageBudgets[groups[i].id] = subBudgets;
      stageDisplay[groups[i].id] = { name: groups[i].name, icon: groups[i].icon, subs: subDisplay };
    }

    var budgetData = {
      totalBudget: Number(totalBudget),
      stageBudgets: stageBudgets,
      stageDisplay: stageDisplay
    };

    var app = getApp();
    var openid = app.globalData.openid;
    var self = this;

    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction("budget", {
        type: "set",
        openid: openid,
        total_budget: Number(totalBudget),
        stage_budgets: stageBudgets,
        stage_display: stageDisplay
      }).then(function (res) {
        if (self._isUnloaded) return;
        if (res.code === 0) {
          wx.setStorageSync("budgetData", budgetData);
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        if (self._isUnloaded) return;
        wx.setStorageSync("budgetData", budgetData);
        wx.showToast({ title: '已保存到本地', icon: 'none' });
        setTimeout(function () { wx.navigateBack(); }, 1500);
      });
    } else {
      wx.setStorageSync("budgetData", budgetData);
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(function () { wx.navigateBack(); }, 1500);
    }
  }
});
