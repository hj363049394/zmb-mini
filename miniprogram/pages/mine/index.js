var stagesData = require("../../data/stages.js");

Page({
  data: {
    isLogin: false,
    openid: "",
    nickName: "装修小白",
    avatarUrl: "",
    city: "杭州",
    area: 0,
    typeName: "",
    currentStageName: "",
    hasProfile: false,
    showLoginPanel: false,
    inputNickName: "",
    tempAvatarUrl: "",
    loginLoading: false,
    showResetPanel: false,
    resetDetect: false,
    resetProgress: false,
    resetBookkeeping: false,
    tucaoStats: {
      postCount: 0,
      replyCount: 0,
      usefulCount: 0
    }
  },

  onLoad: function () {
    this.loadLocalProfile();
  },

  onShow: function () {
    this.loadLocalProfile();
    this.loadCloudProfile();
    this.loadTucaoStats();
  },

  loadLocalProfile: function () {
    // 优先从 accountInfo 读取账户信息（openid + nickName）
    var accountInfo = wx.getStorageSync("accountInfo");
    var userProfile = wx.getStorageSync("userProfile");
    var nickName = "装修小白";
    var avatarUrl = "";
    var city = "杭州";
    var area = 0;
    var openid = "";
    var loginAt = null;

    if (accountInfo) {
      nickName = accountInfo.nickName || userProfile.nickName || "装修小白";
      avatarUrl = accountInfo.avatarUrl || userProfile.avatarUrl || "";
      openid = accountInfo.openid || "";
      loginAt = accountInfo.loginAt || null;
    } else if (userProfile) {
      nickName = userProfile.nickName || "装修小白";
      avatarUrl = userProfile.avatarUrl || "";
      city = userProfile.city || "杭州";
      area = userProfile.area || 0;
    }

    // city/area 仍在 userProfile 中（这些是装修档案信息，非账户信息）
    if (userProfile) {
      city = userProfile.city || city;
      area = userProfile.area || area;
    }

    var typeName = "";
    var currentStageName = "";

    // 获取装修类型名称
    var decorationType = wx.getStorageSync("decoration_type");
    if (decorationType) {
      var types = stagesData.types;
      for (var i = 0; i < types.length; i++) {
        if (types[i].id === decorationType) {
          typeName = types[i].name;
          break;
        }
      }
    }

    // 获取当前阶段名称
    var savedStageIdx = wx.getStorageSync("currentStageIndex");
    var savedSubIdx = wx.getStorageSync("currentSubIndex");
    if (decorationType && (savedStageIdx !== "" && savedStageIdx !== undefined)) {
      var stages = stagesData.getStages(decorationType);
      var stageIdx = savedStageIdx || 0;
      var subIdx = savedSubIdx || 0;
      if (stageIdx < stages.length) {
        var stage = stages[stageIdx];
        if (subIdx < stage.sub_stages.length) {
          currentStageName = stage.name + "-" + stage.sub_stages[subIdx].name;
        } else {
          currentStageName = stage.name;
        }
      }
    }

    this.setData({
      nickName: nickName,
      avatarUrl: avatarUrl,
      city: city,
      area: area,
      openid: openid,
      typeName: typeName,
      currentStageName: currentStageName,
      hasProfile: !!(city && area),
      // 已登录判定：accountInfo 存在且有 openid + nickName
      isLogin: !!(openid && nickName && nickName !== "装修小白")
    });
  },

  loadCloudProfile: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction("user", { type: "getProfile", openid: openid }).then(function (res) {
      if (res.code === 0 && res.data) {
        var profile = res.data;
        var localProfile = wx.getStorageSync("userProfile") || {};
        var updateData = {};
        var needUpdate = false;

        if (profile.nickName && profile.nickName !== localProfile.nickName) {
          updateData.nickName = profile.nickName;
          needUpdate = true;
        }
        if (profile.avatarUrl && profile.avatarUrl !== localProfile.avatarUrl) {
          updateData.avatarUrl = profile.avatarUrl;
          needUpdate = true;
        }

        if (needUpdate) {
          var merged = {};
          for (var key in localProfile) {
            if (localProfile.hasOwnProperty(key)) {
              merged[key] = localProfile[key];
            }
          }
          for (var key2 in updateData) {
            if (updateData.hasOwnProperty(key2)) {
              merged[key2] = updateData[key2];
            }
          }
          wx.setStorageSync("userProfile", merged);
          self.setData({
            nickName: merged.nickName || "装修小白",
            avatarUrl: merged.avatarUrl || "",
            isLogin: !!(merged.nickName && merged.nickName !== "装修小白"),
          });
        }
      }
    }).catch(function () {});
  },

  // 点击"登录"按钮 → 弹出微信授权登录面板
  onProfileTap: function () {
    if (this.data.isLogin) {
      // 已登录，进入资料编辑
      this.setData({
        showLoginPanel: true,
        inputNickName: this.data.nickName !== "装修小白" ? this.data.nickName : "",
        tempAvatarUrl: this.data.avatarUrl || "",
      });
      return;
    }
    // 未登录，弹出授权登录面板
    this.setData({
      showLoginPanel: true,
      inputNickName: "",
      tempAvatarUrl: "",
    });
  },

  onNoop: function () {},

  onHideLogin: function () {
    this.setData({ showLoginPanel: false });
  },

  onInputNickName: function (e) {
    this.setData({ inputNickName: e.detail.value });
  },

  onNicknameBlur: function (e) {
    this.setData({ inputNickName: e.detail.value });
  },

  // 微信官方头像选择回调
  onChooseAvatar: function (e) {
    this.setData({ tempAvatarUrl: e.detail.avatarUrl });
  },

  // 微信一键登录
  onConfirmLogin: function () {
    var that = this;
    var nickName = that.data.inputNickName;
    var tempAvatar = that.data.tempAvatarUrl;

    if (!nickName || !nickName.trim()) {
      wx.showToast({ title: "请先选择微信昵称", icon: "none" });
      return;
    }
    if (!tempAvatar) {
      wx.showToast({ title: "请先选择微信头像", icon: "none" });
      return;
    }

    nickName = nickName.trim();
    that.setData({ loginLoading: true });

    // 如果有新头像（本地临时路径），上传到云存储
    var avatarPromise = Promise.resolve(that.data.avatarUrl);
    if (tempAvatar.indexOf("cloud://") !== 0 && tempAvatar.indexOf("http") !== 0) {
      avatarPromise = that.uploadAvatar(tempAvatar);
    } else {
      avatarPromise = Promise.resolve(tempAvatar);
    }

    avatarPromise.then(function (cloudAvatarUrl) {
      // 调用 app.doLogin 完成微信授权登录
      var app = getApp();
      return app.doLogin({
        nickName: nickName,
        avatarUrl: cloudAvatarUrl
      }).then(function (loginRes) {
        // 登录成功：以 openid + nickName 作为账户信息保存
        var accountInfo = {
          openid: loginRes.openid,
          nickName: nickName,
          avatarUrl: cloudAvatarUrl,
          loginAt: Date.now()
        };

        // 保存账户信息到独立 storage key
        wx.setStorageSync("accountInfo", accountInfo);
        wx.setStorageSync("userProfile", {
          nickName: nickName,
          avatarUrl: cloudAvatarUrl
        });

        // 更新页面状态
        that.setData({
          nickName: nickName,
          avatarUrl: cloudAvatarUrl,
          openid: loginRes.openid,
          isLogin: true,
          showLoginPanel: false,
          loginLoading: false,
        });

        wx.showToast({ title: "微信登录成功", icon: "success" });
      });
    }).catch(function (err) {
      console.error("登录失败:", err);
      that.setData({ loginLoading: false });
      wx.showToast({
        title: (err && err.errMsg) || "登录失败，请重试",
        icon: "none"
      });
    });
  },

  // 上传头像到云存储
  uploadAvatar: function (filePath) {
    return wx.cloud.uploadFile({
      cloudPath: "avatars/" + Date.now() + "_" + Math.random().toString(36).substr(2, 9) + ".jpg",
      filePath: filePath,
    }).then(function (res) {
      return res.fileID;
    });
  },

  syncToCloud: function (localProfile) {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;
    if (!localProfile.nickName && !localProfile.avatarUrl) return;

    app.callCloudFunction("user", {
      type: "updateProfile",
      openid: openid,
      nickName: localProfile.nickName || "",
      avatarUrl: localProfile.avatarUrl || "",
    }).then(function () {
      console.log("用户信息已同步到云端");
    }).catch(function () {
      console.log("用户信息同步云端失败，已保存本地");
    });
  },

  onEditProfile: function () {
    wx.navigateTo({ url: "/pages/profile/edit" });
  },

  onChangeType: function () {
    wx.navigateTo({ url: "/pages/type-select/index" });
  },

  onKnowledge: function () {
    wx.navigateTo({ url: "/pages/knowledge/index" });
  },

  onWorker: function () {
    wx.navigateTo({ url: "/pages/worker/index" });
  },

  onInspiration: function () {
    wx.navigateTo({ url: "/pages/inspiration/index" });
  },

  onMyTucao: function () {
    wx.switchTab({ url: "/pages/tucao/index" });
  },

  loadTucaoStats: function () {
    var that = this;
    var openid = getApp().globalData.openid || wx.getStorageSync("openid") || "";
    if (!openid) return;

    // 统计我的吐槽数
    wx.cloud.database().collection("tucao_posts").where({
      _openid: openid
    }).count().then(function (res1) {
      // 统计我的回应数
      return wx.cloud.database().collection("tucao_replies").where({
        _openid: openid
      }).count().then(function (res2) {
        // 统计被认同数：我发的帖子和回应被别人标记有用的总数
        return wx.cloud.database().collection("tucao_posts").where({
          _openid: openid
        }).field({ _id: true }).get().then(function (postRes) {
          var postIds = (postRes.data || []).map(function (p) { return p._id })
          if (postIds.length === 0) {
            that.setData({
              tucaoStats: {
                postCount: res1.total,
                replyCount: res2.total,
                usefulCount: 0
              }
            });
            return;
          }
          return wx.cloud.database().collection("tucao_replies").where({
            _openid: openid
          }).field({ _id: true }).get().then(function (replyRes) {
            var replyIds = (replyRes.data || []).map(function (r) { return r._id })
            var allTargetIds = postIds.concat(replyIds)
            return wx.cloud.database().collection("tucao_useful").where({
              targetId: wx.cloud.database.command.in(allTargetIds)
            }).count().then(function (res3) {
              that.setData({
                tucaoStats: {
                  postCount: res1.total,
                  replyCount: res2.total,
                  usefulCount: res3.total
                }
              });
            });
          });
        });
      });
    }).catch(function (err) {
      console.log("加载吐槽统计失败:", err);
    });
  },

  onAlmanac: function () {
    wx.navigateTo({ url: "/pages/almanac/index" });
  },

  onBudgetSet: function () {
    wx.navigateTo({ url: "/pages/budget/index" });
  },

  onComingSoon: function () {
    wx.showToast({ title: "该功能将在V1.2版本上线", icon: "none" });
  },

  onAbout: function () {
    wx.showModal({
      title: "关于装明白",
      content: "装明白 —— 你的装修陪伴者，从头到尾不糊涂\nV1.5\n\n帮你验收避坑、跟踪进度、记好每一笔账，装修路上不再焦虑。",
      showCancel: false,
    });
  },

  onResetData: function () {
    this.setData({
      showResetPanel: true,
      resetDetect: false,
      resetProgress: false,
      resetBookkeeping: false,
    });
  },

  onHideReset: function () {
    this.setData({ showResetPanel: false });
  },

  onToggleResetDetect: function () {
    this.setData({ resetDetect: !this.data.resetDetect });
  },

  onToggleResetProgress: function () {
    this.setData({ resetProgress: !this.data.resetProgress });
  },

  onToggleResetBookkeeping: function () {
    this.setData({ resetBookkeeping: !this.data.resetBookkeeping });
  },

  onConfirmReset: function () {
    var d = this.data;
    if (!d.resetDetect && !d.resetProgress && !d.resetBookkeeping) {
      wx.showToast({ title: "请选择要重置的数据", icon: "none" });
      return;
    }

    var names = [];
    if (d.resetDetect) names.push("避坑指南");
    if (d.resetProgress) names.push("装修进度");
    if (d.resetBookkeeping) names.push("记账");

    var self = this;
    wx.showModal({
      title: "确认重置",
      content: "将清除「" + names.join("、") + "」的所有数据，此操作不可恢复，确认继续？",
      confirmColor: "#ff6b35",
      success: function (res) {
        if (!res.confirm) return;

        if (d.resetDetect) {
          var types = ['rough', 'second', 'partial', 'luxury'];
          for (var t = 0; t < types.length; t++) {
            wx.removeStorageSync(types[t] + "_checkResults");
            wx.removeStorageSync(types[t] + "_checkResults"); // result page key
            var trades = ["水电", "防水", "瓦工", "木工", "油漆", "安装", "局部拆除", "成品保护", "原有设施评估", "墙面翻新", "灯具更换", "卫浴更换", "家具选购"];
            for (var i = 0; i < trades.length; i++) {
              wx.removeStorageSync(types[t] + '_checklist_results_' + trades[i]);
              wx.removeStorageSync(types[t] + '_checklist_report_' + trades[i]);
            }
            wx.removeStorageSync(types[t] + '_latest_report');
            wx.removeStorageSync(types[t] + '_completedSubs');
          }
          // 兼容旧版本无前缀的key
          wx.removeStorageSync("checkResults");
          var oldTrades = ["水电", "防水", "瓦工", "木工", "油漆", "安装"];
          for (var k = 0; k < oldTrades.length; k++) {
            wx.removeStorageSync("checklist_" + oldTrades[k]);
          }
          self.resetCloudData("checklist");
        }

        if (d.resetProgress) {
          wx.removeStorageSync("currentStage");
          wx.removeStorageSync("currentStageIndex");
          wx.removeStorageSync("currentSubIndex");
          self.resetCloudData("progress");
        }

        if (d.resetBookkeeping) {
          var bkTypes = ['rough', 'second', 'partial', 'luxury'];
          for (var b = 0; b < bkTypes.length; b++) {
            wx.removeStorageSync(bkTypes[b] + "_bookkeepingRecords");
            wx.removeStorageSync(bkTypes[b] + "_bookkeepingSummary");
          }
          // 兼容旧版本
          wx.removeStorageSync("bookkeepingRecords");
          wx.removeStorageSync("bookkeepingSummary");
          wx.removeStorageSync("budgetData");
          self.resetCloudData("bookkeeping");
          self.resetCloudData("budget");
        }

        self.setData({ showResetPanel: false });
        wx.showToast({ title: "重置成功", icon: "success" });
      },
    });
  },

  resetCloudData: function (module) {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    app.callCloudFunction(module, {
      type: "resetData",
      openid: openid,
    }).then(function () {
      console.log(module + " 云端数据已重置");
    }).catch(function () {
      console.log(module + " 云端数据重置失败");
    });
  },
});
