var checklistData = require("../../data/checklist.js");
var phoneAuth = require("../../utils/phone-auth.js");

var priceEstimate = {
  sd_01: [800, 1500], sd_02: [500, 1200], sd_03: [800, 1500], sd_04: [300, 800],
  sd_05: [500, 1200], sd_06: [200, 500], sd_07: [100, 300], sd_08: [600, 1200],
  sd_09: [200, 500], sd_10: [200, 500], sd_11: [100, 300], sd_12: [500, 1500],
  sd_13: [300, 800], sd_14: [800, 2000], sd_15: [100, 300],
  fs_01: [800, 2000], fs_02: [500, 1500], fs_03: [300, 800], fs_04: [200, 500],
  fs_05: [200, 500], fs_06: [200, 500], fs_07: [100, 300], fs_08: [300, 800],
  fs_09: [200, 500], fs_10: [200, 500],
  wg_01: [300, 800], wg_02: [500, 1200], wg_03: [300, 800], wg_04: [200, 500],
  wg_05: [100, 300], wg_06: [500, 1500], wg_07: [100, 300], wg_08: [200, 500],
  wg_09: [100, 300], wg_10: [200, 500], wg_11: [200, 500], wg_12: [300, 800],
  mg_01: [300, 800], mg_02: [500, 1200], mg_03: [500, 1500], mg_04: [500, 2000],
  mg_05: [200, 500], mg_06: [300, 800], mg_07: [200, 500], mg_08: [200, 500],
  mg_09: [300, 800], mg_10: [300, 800],
  yq_01: [500, 1200], yq_02: [300, 800], yq_03: [300, 800], yq_04: [500, 1500],
  yq_05: [200, 500], yq_06: [100, 300], yq_07: [200, 500], yq_08: [100, 300],
  yq_09: [300, 800], yq_10: [200, 500],
  az_01: [300, 800], az_02: [200, 500], az_03: [100, 300], az_04: [200, 500],
  az_05: [100, 300], az_06: [100, 300], az_07: [200, 500], az_08: [200, 500],
};

Page({
  data: {
    trade: "",
    leakItems: [],
    uncertainItems: [],
    passedItems: [],
    totalLeak: 0,
    totalUncertain: 0,
    totalPassed: 0,
    redCount: 0,
    yellowCount: 0,
    greenCount: 0,
    noMissing: false,
    checkedStr: "",
    uncheckedStr: "",
    uncertainStr: "",
    showPassed: false,
  },

  onLoad: function (options) {
    var trade = options.trade || "水电";
    var checkedStr = options.checked ? decodeURIComponent(options.checked) : "";
    var uncheckedStr = options.unchecked ? decodeURIComponent(options.unchecked) : "";
    var uncertainStr = options.uncertain ? decodeURIComponent(options.uncertain) : "";

    this.setData({
      checkedStr: checkedStr,
      uncheckedStr: uncheckedStr,
      uncertainStr: uncertainStr,
    });

    var checkedIds = checkedStr ? checkedStr.split(",") : [];
    var uncheckedIds = uncheckedStr ? uncheckedStr.split(",") : [];
    var uncertainIds = uncertainStr ? uncertainStr.split(",") : [];

    var allItems = checklistData[trade] ? checklistData[trade].items : [];
    var leakItems = [];
    var uncertainItems = [];
    var passedItems = [];
    var redCount = 0, yellowCount = 0, greenCount = 0;

    for (var i = 0; i < uncheckedIds.length; i++) {
      var id = uncheckedIds[i];
      if (!id) continue;
      var item = this.findItem(allItems, id);
      if (item) {
        var price = priceEstimate[id] || [100, 300];
        var newItem = this.cloneItem(item);
        newItem.priceMin = price[0];
        newItem.priceMax = price[1];
        leakItems.push(newItem);
        if (item.level === "red") redCount++;
        else if (item.level === "yellow") yellowCount++;
        else greenCount++;
      }
    }

    for (var i = 0; i < uncertainIds.length; i++) {
      var id = uncertainIds[i];
      if (!id) continue;
      var item = this.findItem(allItems, id);
      if (item) {
        uncertainItems.push(this.cloneItem(item));
      }
    }

    for (var i = 0; i < checkedIds.length; i++) {
      var id = checkedIds[i];
      if (!id) continue;
      var item = this.findItem(allItems, id);
      if (item) {
        passedItems.push(this.cloneItem(item));
      }
    }

    this.setData({
      trade: trade,
      leakItems: leakItems,
      uncertainItems: uncertainItems,
      passedItems: passedItems,
      totalLeak: leakItems.length,
      totalUncertain: uncertainItems.length,
      totalPassed: passedItems.length,
      redCount: redCount,
      yellowCount: yellowCount,
      greenCount: greenCount,
      noMissing: leakItems.length === 0 && uncertainItems.length === 0,
    });

    this.saveToLocal();

    // 手机号授权引导（验收完成查看结果时）
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = decorationType + '_';
    var completedSubs = wx.getStorageSync(prefix + 'completedSubs') || [];
    phoneAuth.checkAndShow(this, 'a2_checklist_first', { checklistCount: completedSubs.length });
    phoneAuth.checkAndShow(this, 'b2_checklist', { checklistCount: completedSubs.length });
  },

  findItem: function (allItems, id) {
    for (var j = 0; j < allItems.length; j++) {
      if (allItems[j].id === id) return allItems[j];
    }
    return null;
  },

  cloneItem: function (item) {
    var newItem = {};
    for (var key in item) {
      if (item.hasOwnProperty(key)) {
        newItem[key] = item[key];
      }
    }
    return newItem;
  },

  saveToLocal: function () {
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var typePrefix = decorationType + '_';
    var allResults = wx.getStorageSync(typePrefix + "checkResults") || {};
    allResults[this.data.trade] = {
      trade: this.data.trade,
      uncheckedCount: this.data.totalLeak,
      uncertainCount: this.data.totalUncertain,
      redCount: this.data.redCount,
      yellowCount: this.data.yellowCount,
      greenCount: this.data.greenCount,
      date: new Date().toISOString().slice(0, 10),
      checked: this.data.checkedStr,
      unchecked: this.data.uncheckedStr,
      uncertain: this.data.uncertainStr,
    };
    wx.setStorageSync(typePrefix + "checkResults", allResults);
    // 同步到云端 check_results 集合（按 openid + type）
    var app = getApp();
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('checklist', {
        type: 'saveCheckResults',
        decorationType: decorationType,
        results: allResults
      }).then(function(res) {
        console.log('[saveToLocal] checkResults 已同步', res);
      }).catch(function(err) {
        console.log('[saveToLocal] checkResults 同步失败', err);
      });
    }
  },

  onTogglePassed: function () {
    this.setData({ showPassed: !this.data.showPassed });
  },

  onCopyChecklist: function () {
    var text = "【" + this.data.trade + "检测清单】\n\n";

    if (this.data.leakItems.length > 0) {
      text += "🚨 漏项（报价没有，需补上）：\n";
      for (var i = 0; i < this.data.leakItems.length; i++) {
        var item = this.data.leakItems[i];
        text += (i + 1) + ". " + item.name;
        if (item.check_suggestion) {
          text += " → " + item.check_suggestion;
        }
        text += "\n";
      }
      text += "\n";
    }

    if (this.data.uncertainItems.length > 0) {
      text += "⚠️ 需确认（不确定有没有）：\n";
      for (var i = 0; i < this.data.uncertainItems.length; i++) {
        var item = this.data.uncertainItems[i];
        text += (i + 1) + ". " + item.name;
        if (item.check_suggestion) {
          text += " → " + item.check_suggestion;
        }
        text += "\n";
      }
      text += "\n";
    }

    text += "—— 来自「装明白」避坑指南";

    wx.setClipboardData({
      data: text,
      success: function () {
        wx.showToast({ title: "已复制到剪贴板", icon: "success" });
      },
    });
  },

  onCheckOther: function () {
    wx.switchTab({
      url: "/pages/detect/index",
    });
  },

  onContinueCheck: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    typePrefix = typePrefix + '_';
    var allResults = wx.getStorageSync(typePrefix + "checkResults") || {};
    var result = allResults[this.data.trade];
    var checkedParam = "";
    var uncertainParam = "";
    if (result) {
      checkedParam = result.checked ? encodeURIComponent(result.checked) : "";
      uncertainParam = result.uncertain ? encodeURIComponent(result.uncertain) : "";
    }
    wx.navigateTo({
      url: "/pages/checklist/checklist?trade=" + this.data.trade + "&checked=" + checkedParam + "&uncertain=" + uncertainParam,
    });
  },

  onDeepReport: function () {
    wx.showToast({ title: "该功能将在V4版本上线", icon: "none" });
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      path: '/pages/checklist/checklist'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」装修验收清单，帮你避开装修坑',
      query: ''
    };
  }
});
