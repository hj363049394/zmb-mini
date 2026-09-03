var stagesData = require('../../data/stages.js');

// 待触发手机号授权场景队列（避免在 navigateBack 前触发导致弹窗被销毁）
// 存入 globalData._pendingPhoneAuthScenes，由 progress/index onShow 消费
function enqueuePendingPhoneAuth(sceneKey, sceneData) {
  var app = getApp();
  if (!app.globalData._pendingPhoneAuthScenes) {
    app.globalData._pendingPhoneAuthScenes = [];
  }
  app.globalData._pendingPhoneAuthScenes.push({ sceneKey: sceneKey, sceneData: sceneData });
}

Page({
  data: {
    totalBudget: '',
    stageGroups: [],   // [{name: '水电瓦工', icon: '🏗️', subStages: [{name: '拆改', budget: 0}, ...]}]
    totalSubBudget: 0,
    decorationType: 'rough',
    // V1.14 家庭共享状态
    familyShared: false
  },

  onLoad: function () {
    // V1.14：读取家庭共享状态
    this.setData({ familyShared: !!getApp().globalData.family_id });
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    // Build stage groups with sub-stages（含 id，用于双写：stage_id+stage_name 全局唯一化）
    var stageGroups = stages.map(function (stage) {
      return {
        id: stage.id,
        name: stage.name,
        icon: stage.icon,
        subStages: stage.sub_stages.map(function (sub) {
          return { id: sub.id, name: sub.name, budget: 0 };
        })
      };
    });

    // Load saved budget data（按装修类型分键）
    var savedBudget = wx.getStorageSync(type + '_budgetData');
    if (savedBudget && savedBudget.totalBudget) {
      this.setData({ totalBudget: savedBudget.totalBudget });
      if (savedBudget.stageBudgets) {
        // 兼容新旧两种 keying：
        //   新格式：stageBudgets[stage_id][sub_stage_id] = number
        //   旧格式：stageBudgets[stage_name][sub_stage_name] = number（含历史阶段名）
        // 优先按 id 匹配；id 匹配失败时按 name + LEGACY_STAGE_NAME_TO_ID 兜底
        var stageBudgets = savedBudget.stageBudgets || {};
        var legacyMap = stagesData.LEGACY_STAGE_NAME_TO_ID || {};

        stageGroups.forEach(function (group) {
          // 1) 优先按 stage_id 直接命中
          var subBudgets = stageBudgets[group.id];
          // 2) id 未命中时按 name 兜底（包括历史名：通过 LEGACY_STAGE_NAME_TO_ID 反向匹配）
          if (!subBudgets) {
            // 直接按当前 name 命中（旧格式 keying 用了当前名）
            if (stageBudgets[group.name]) {
              subBudgets = stageBudgets[group.name];
            } else {
              // 反查历史名映射表，找映射到当前 stage_id 的旧名
              Object.keys(legacyMap).forEach(function (legacyName) {
                if (legacyMap[legacyName] === group.id && stageBudgets[legacyName] && !subBudgets) {
                  subBudgets = stageBudgets[legacyName];
                }
              });
            }
          }
          if (subBudgets) {
            group.subStages.forEach(function (sub) {
              // 优先按 sub_stage_id 命中，fallback 按 sub_stage name
              if (subBudgets[sub.id] !== undefined) {
                sub.budget = subBudgets[sub.id];
              } else if (subBudgets[sub.name] !== undefined) {
                sub.budget = subBudgets[sub.name];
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
    // V1.14：累加后截断到小数点后2位，避免浮点数精度问题
    this.setData({ totalSubBudget: Math.round(total * 100) / 100 });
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

    // 计算已设置预算的阶段数（用于 B4 手机号授权引导话术）
    var budgetStageCount = 0;
    Object.keys(stageBudgets).forEach(function (stageId) {
      var subs = stageBudgets[stageId];
      var hasAmount = false;
      Object.keys(subs).forEach(function (subId) {
        if (Number(subs[subId]) > 0) hasAmount = true;
      });
      if (hasAmount) budgetStageCount++;
    });

    // 只推送预算数据到 budget_data 集合（不 pull，避免云端旧数据覆盖刚保存的本地新数据）
    function syncBudgetToCloud() {
      var syncData = app.collectBudgetData();
      app.callCloudFunction("sync", { action: "pushBudget", data: syncData }).catch(function () {});
    }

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
          // 按装修类型分键写入本地
          wx.setStorageSync(self.data.decorationType + "_budgetData", budgetData);
          // 只推送预算到云端 budget_data 集合（不 pull，避免旧数据覆盖）
          syncBudgetToCloud();
          wx.showToast({ title: '保存成功', icon: 'success' });
          // 手机号授权引导（B4预算保存）：延迟到返回主页后触发
          enqueuePendingPhoneAuth('b4_budget', { budgetStageCount: budgetStageCount });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        } else {
          // 云函数返回失败，仍保存到本地
          wx.setStorageSync(self.data.decorationType + "_budgetData", budgetData);
          wx.showToast({ title: '已保存到本地', icon: 'none' });
          enqueuePendingPhoneAuth('b4_budget', { budgetStageCount: budgetStageCount });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        if (self._isUnloaded) return;
        // 云函数调用失败，保存到本地
        wx.setStorageSync(self.data.decorationType + "_budgetData", budgetData);
        wx.showToast({ title: '已保存到本地', icon: 'none' });
        // 手机号授权引导（B4预算保存）：延迟到返回主页后触发
        enqueuePendingPhoneAuth('b4_budget', { budgetStageCount: budgetStageCount });
        setTimeout(function () { wx.navigateBack(); }, 1500);
      });
    } else {
      // 无 openid 或云开发不可用，仅保存到本地
      wx.setStorageSync(this.data.decorationType + "_budgetData", budgetData);
      wx.showToast({ title: '保存成功', icon: 'success' });
      // 手机号授权引导（B4预算保存）：延迟到返回主页后触发
      enqueuePendingPhoneAuth('b4_budget', { budgetStageCount: budgetStageCount });
      setTimeout(function () { wx.navigateBack(); }, 1500);
    }
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修预算，一起装个家',
      path: '/pages/bookkeeping/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修预算，一起装个家',
      query: ''
    };
  }
});
