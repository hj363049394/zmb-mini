var stagesData = require("../../data/stages.js");
var favorite = require("../../utils/favorite.js");
var phoneAuth = require("../../utils/phone-auth.js");

Page({
  data: {
    isLogin: false,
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
    },
    // V2.5.4/V2.5.5 我的发布统计：发布数 + 未读评论总数
    publishStats: {
      count: 0,
      unread: 0
    },
    // V1.14：家庭共享状态
    familyCount: 0,
    familyBadge: false,
    // 知识库收藏数量
    favCount: 0,
    // 手机号授权状态
    isPhoneAuthorized: false,
    maskedPhone: '',
    // C4 同步状态卡片数据
    syncStats: {
      billCount: 0,
      checklistCount: 0,
      stageName: '',
      favCount: 0,
      budgetStageCount: 0,
      hasData: false
    }
  },

  onLoad: function () {
    this.loadLocalProfile();
    this.setData({ assistantEnabled: require('../../config/assistant.js').ENABLED });
  },

  onShow: function () {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 });
    }
    this.loadLocalProfile();
    this.loadCloudProfile();
    this.loadTucaoStats();
    this.loadMyPublishStats();
    // V1.14：加载家庭共享状态
    this.loadFamilyStatus();
    // 刷新知识库收藏数量（本地即时）+ 云端同步（异步刷新）
    this.setData({ favCount: favorite.count() });
    var self = this;
    favorite.syncFromCloud().then(function (changed) {
      if (changed) self.setData({ favCount: favorite.count() });
    });
    // 刷新手机号授权状态 + C4 同步状态卡片
    this.loadPhoneAuthStatus();
    this.loadSyncStats();
  },

  onUnload: function() {
    this._isUnloaded = true;
  },

  loadLocalProfile: function () {
    var cached = wx.getStorageSync("userProfile");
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

    var updateData = {
      typeName: typeName,
      currentStageName: currentStageName,
    };

    if (cached) {
      updateData.nickName = cached.nickName || "装修小白";
      updateData.avatarUrl = cached.avatarUrl || "";
      updateData.city = cached.city || "杭州";
      updateData.area = cached.area || 0;
      updateData.hasProfile = !!(cached.city && cached.area);
      updateData.isLogin = !!(cached.nickName && cached.nickName !== "装修小白");
    }

    this.setData(updateData);
  },

  loadCloudProfile: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || app.globalData.cloudAvailable === false) return;

    var self = this;
    app.callCloudFunction("user", { type: "getProfile", openid: openid }).then(function (res) {
      if (self._isUnloaded) return;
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

  onProfileTap: function () {
    this.setData({
      showLoginPanel: true,
      inputNickName: this.data.nickName !== "装修小白" ? this.data.nickName : "",
      tempAvatarUrl: this.data.avatarUrl || "",
    });
  },

  onNoop: function () {},

  onHideLogin: function () {
    this.setData({ showLoginPanel: false });
  },

  onInputNickName: function (e) {
    this.setData({ inputNickName: e.detail.value });
  },

  // 从相册/拍照上传头像
  onChooseAvatarFromAlbum: function () {
    var that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        var tempFilePath = res.tempFiles[0].tempFilePath;
        that.setData({ tempAvatarUrl: tempFilePath });
      }
    });
  },

  onConfirmLogin: function () {
    var that = this;
    var nickName = that.data.inputNickName;
    if (!nickName || !nickName.trim()) {
      wx.showToast({ title: "请输入昵称", icon: "none" });
      return;
    }

    nickName = nickName.trim();
    that.setData({ loginLoading: true });

    var app = getApp();
    var openid = app.globalData.openid;
    var tempAvatar = that.data.tempAvatarUrl;

    // 第一步：上传新头像到云存储（若有本地临时图）
    // 仅 cloud:// 才是已上传到云存储的 fileID，可跳过上传
    // 注意：微信开发者工具的本地临时文件路径以 'http://tmp/' 开头，不能误判为已上传 URL，
    // 否则会跳过上传导致另一端头像不显示 + <image> 标签把 'tmp' 当域名解析报 ERR_NAME_NOT_RESOLVED
    var avatarPromise = Promise.resolve(that.data.avatarUrl);
    var uploadedNewAvatar = false;
    if (tempAvatar && tempAvatar.indexOf("cloud://") !== 0) {
      avatarPromise = that.uploadAvatar(tempAvatar);
      uploadedNewAvatar = true;
    } else if (tempAvatar) {
      avatarPromise = Promise.resolve(tempAvatar);
    }

    avatarPromise.then(function (cloudAvatarUrl) {
      // 第二步：内容安全检测（昵称文本 + 头像图片）
      var checkPromises = [];

      // 昵称文本检测
      if (openid && openid !== "local_dev_user") {
        checkPromises.push(
          app.callCloudFunction("contentCheck", {
            action: "checkText",
            content: nickName,
            scene: 2,
            openid: openid
          })
        );
      } else {
        checkPromises.push(Promise.resolve({ code: 0 }));
      }

      // 头像图片检测（仅新上传的头像需检测）
      if (uploadedNewAvatar && cloudAvatarUrl && cloudAvatarUrl.indexOf("cloud://") === 0 && openid && openid !== "local_dev_user") {
        checkPromises.push(
          app.callCloudFunction("contentCheck", {
            action: "checkImage",
            fileID: cloudAvatarUrl
          })
        );
      } else {
        checkPromises.push(Promise.resolve({ code: 0 }));
      }

      return Promise.all(checkPromises).then(function (results) {
        var textResult = results[0];
        var imgResult = results[1];

        // 文本不合规
        if (textResult && textResult.code === 1) {
          // 清理刚上传的头像
          if (uploadedNewAvatar && cloudAvatarUrl) {
            that.deleteAvatar(cloudAvatarUrl);
          }
          that.setData({ loginLoading: false });
          wx.showModal({
            title: "提示",
            content: "昵称包含违规信息，请修改后重新提交",
            showCancel: false
          });
          return Promise.reject(new Error("text_check_fail"));
        }

        // 图片不合规
        if (imgResult && imgResult.code === 1) {
          // 清理刚上传的头像
          if (uploadedNewAvatar && cloudAvatarUrl) {
            that.deleteAvatar(cloudAvatarUrl);
          }
          that.setData({ loginLoading: false });
          wx.showModal({
            title: "提示",
            content: "头像图片包含违规信息，请更换后重新上传",
            showCancel: false
          });
          return Promise.reject(new Error("img_check_fail"));
        }

        // 检测通过，保存资料
        that.setData({
          nickName: nickName,
          avatarUrl: cloudAvatarUrl,
          isLogin: true,
          showLoginPanel: false,
          loginLoading: false,
        });

        var localProfile = wx.getStorageSync("userProfile") || {};
        localProfile.nickName = nickName;
        localProfile.avatarUrl = cloudAvatarUrl;
        wx.setStorageSync("userProfile", localProfile);

        that.syncToCloud(localProfile);
        wx.showToast({ title: "保存成功", icon: "success" });
      });
    }).catch(function (err) {
      console.error("登录失败:", err);
      if (that.data.loginLoading) {
        that.setData({ loginLoading: false });
        // 内容安全校验失败已单独提示，其他错误才显示通用提示
        if (err && (err.message === "text_check_fail" || err.message === "img_check_fail")) {
          return;
        }
        wx.showToast({ title: "保存失败，请重试", icon: "none" });
      }
    });
  },

  // 删除云存储头像文件（内容安全未通过时清理）
  deleteAvatar: function (fileID) {
    if (!fileID || fileID.indexOf("cloud://") !== 0) return;
    wx.cloud.deleteFile({ fileList: [fileID] }).catch(function () {});
  },

  // 上传头像到云存储
  uploadAvatar: function (filePath) {
    return wx.cloud.uploadFile({
      cloudPath: "avatars/" + Date.now() + "_" + Math.random().toString(36).substr(2, 9) + ".jpg",
      filePath: filePath,
    }).then(function (res) {
      // 校验返回的 fileID 确实是云存储路径，避免静默失败导致另一端头像不显示
      if (res && res.fileID && res.fileID.indexOf("cloud://") === 0) {
        return res.fileID;
      }
      return Promise.reject(new Error("上传成功但 fileID 异常: " + (res && res.fileID)));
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

  onAssistant: function () {
    wx.navigateTo({ url: "/pages/assistant/index" });
  },

  onFavorites: function () {
    wx.navigateTo({ url: "/pages/knowledge/favorites/index" });
  },

  onWorker: function () {
    wx.navigateTo({ url: "/pages/worker/index" });
  },

  onInspiration: function () {
    wx.navigateTo({ url: "/pages/inspiration/index" });
  },

  // 我的吐槽：tucaoEnabled=false 时显示友好提示，=true 时恢复跳转
  onMyTucao: function () {
    var app = getApp();
    if (app.globalData.tucaoEnabled) {
      wx.navigateTo({ url: "/pages/tucao/index" });
    } else {
      app.showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区，完成后会重新开放，敬请期待后续版本~'
      );
    }
  },

  loadTucaoStats: function () {
    var that = this;
    var openid = getApp().globalData.openid || wx.getStorageSync("openid") || "";
    if (!openid) return;

    // 统计我的吐槽数
    wx.cloud.database().collection("tucao_posts").where({
      _openid: openid
    }).count().then(function (res1) {
      if (that._isUnloaded) return;
      // 统计我的回应数
      return wx.cloud.database().collection("tucao_replies").where({
        _openid: openid
      }).count().then(function (res2) {
        if (that._isUnloaded) return;
        // 统计被认同数：我发的帖子和回应被别人标记有用的总数
        return wx.cloud.database().collection("tucao_posts").where({
          _openid: openid
        }).field({ _id: true }).get().then(function (postRes) {
          if (that._isUnloaded) return;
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
              targetId: wx.cloud.database().command.in(allTargetIds)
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

  // V2.5.4/V2.5.5 我的发布入口：直达广场「我的发布」子 Tab
  onMyComment: function () {
    var app = getApp();
    app.globalData.pendingSquareTab = 'mine';
    app.globalData.pendingSquareSubTab = 'publish';
    wx.switchTab({ url: '/pages/square/index' });
  },

  // V2.5.4 加载我的发布统计（发布数 + 未读评论总数），复用 square.listMyPublished
  loadMyPublishStats: function () {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
      that.setData({ publishStats: { count: 0, unread: 0 } });
      return;
    }
    app.callCloudFunction('square', {
      action: 'listMyPublished',
      openid: openid,
      pageNum: 1,
      pageSize: 100
    }).then(function (res) {
      if (that._isUnloaded) return;
      if (res && res.code === 200 && res.data) {
        that.setData({
          publishStats: {
            count: res.data.total || 0,
            unread: res.data.unreadTotal || 0
          }
        });
      } else {
        that.setData({ publishStats: { count: 0, unread: 0 } });
      }
    }).catch(function () {
      if (that._isUnloaded) return;
      that.setData({ publishStats: { count: 0, unread: 0 } });
    });
  },

  onAlmanac: function () {
    wx.navigateTo({ url: "/pages/almanac/index" });
  },

  onBudgetSet: function () {
    wx.navigateTo({ url: "/pages/budget/index" });
  },

  // V1.14：家庭共享入口
  onFamilyShare: function () {
    // V1.14：进入家庭组管理页后清除红点
    try { wx.removeStorageSync("family_badge_ts"); } catch (e) {}
    this.setData({ familyBadge: false });
    wx.navigateTo({ url: "/pages/family/index" });
  },

  // V1.14：加载家庭共享状态（成员数 + 动态红点）
  loadFamilyStatus: function () {
    var self = this;
    var app = getApp();
    if (!app.globalData.openid || app.globalData.openid === "local_dev_user") {
      self.setData({ familyCount: 0, familyBadge: false });
      return;
    }
    if (!app.globalData.family_id) {
      self.setData({ familyCount: 0, familyBadge: false });
      return;
    }
    // 已加入家庭组，拉取成员数 + 动态红点
    app.callCloudFunction("user", { type: "getFamilyInfo" }).then(function (res) {
      if (self._isUnloaded) return;
      if (res.code === 0 && res.data) {
        self.setData({ familyCount: (res.data.members || []).length });
        // V1.14：检查家庭动态红点
        self.checkFamilyBadge();
      } else {
        self.setData({ familyCount: 0, familyBadge: false });
      }
    }).catch(function () {
      if (!self._isUnloaded) self.setData({ familyCount: 0, familyBadge: false });
    });
  },

  // V1.14：检查家庭动态红点（有新动态时显示）
  checkFamilyBadge: function () {
    var self = this;
    getApp().callCloudFunction("user", { type: "getFamilyActivities" }).then(function (res) {
      if (self._isUnloaded) return;
      if (res.code === 0 && res.data && res.data.activities && res.data.activities.length > 0) {
        var latestTs = res.data.activities[0].timestamp || 0;
        var viewedTs = 0;
        try { viewedTs = wx.getStorageSync("family_badge_ts") || 0; } catch (e) {}
        // 最新动态时间 > 上次查看时间 → 显示红点
        self.setData({ familyBadge: latestTs > viewedTs });
      } else {
        self.setData({ familyBadge: false });
      }
    }).catch(function () {
      if (!self._isUnloaded) self.setData({ familyBadge: false });
    });
  },

  onComingSoon: function () {
    wx.showToast({ title: "该功能将在V1.2版本上线", icon: "none" });
  },

  // ===== 手机号授权 =====

  loadPhoneAuthStatus: function () {
    this.setData({
      isPhoneAuthorized: phoneAuth.isAuthorized(),
      maskedPhone: phoneAuth.getMaskedPhone()
    });
  },

  // 手机号绑定成功回调：及时刷新"我的"页面状态（解绑后重新绑定的场景）
  onPhoneBindSuccess: function () {
    this.loadPhoneAuthStatus();
    this.loadSyncStats();
  },

  loadSyncStats: function () {
    var decorationType = wx.getStorageSync('decoration_type') || '';
    var prefix = decorationType ? decorationType + '_' : '';

    // 账单数
    var records = wx.getStorageSync(prefix + 'bookkeepingRecords') || [];
    var billCount = records.length;

    // 验收数
    var completedSubs = wx.getStorageSync(prefix + 'completedSubs') || [];
    var checklistCount = completedSubs.length;

    // 装修进度（使用 stagesData.getStages 获取正确阶段列表）
    // subStageStatus 的 key 仅为 subId（与 progress/index.js、checklist.js 写入格式一致）
    var stageName = '';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var stages = stagesData.getStages(decorationType);
    for (var i = 0; i < stages.length; i++) {
      var subs = stages[i].sub_stages || [];
      for (var j = 0; j < subs.length; j++) {
        if (subStageStatus[subs[j].id] === 'completed') {
          stageName = stages[i].name;
          break;
        }
      }
      if (stageName) break;
    }

    // 收藏数
    var favCount = favorite.count();

    // 预算阶段数（budgetData 结构为 { stageBudgets: { stageId: { subId: amount } } }）
    var budgetData = wx.getStorageSync(prefix + 'budgetData') || {};
    var budgetStageCount = 0;
    var stageBudgets = budgetData.stageBudgets || {};
    Object.keys(stageBudgets).forEach(function (stageId) {
      var subs = stageBudgets[stageId] || {};
      var hasAmount = false;
      Object.keys(subs).forEach(function (subId) {
        if (Number(subs[subId]) > 0) hasAmount = true;
      });
      if (hasAmount) budgetStageCount++;
    });

    var hasData = billCount > 0 || checklistCount > 0 || stageName || favCount > 0 || budgetStageCount > 0;

    this.setData({
      syncStats: {
        billCount: billCount,
        checklistCount: checklistCount,
        stageName: stageName,
        favCount: favCount,
        budgetStageCount: budgetStageCount,
        hasData: hasData
      }
    });
  },

  // 同步说明弹框（点击 ℹ️ 图标触发）
  onShowSyncDesc: function () {
    wx.showModal({
      title: '数据同步说明',
      content: '绑定手机号后，这些数据将：\n· 自动同步到你的所有设备\n· 换手机时一键找回\n· 家人修改进度你立刻能看到',
      showCancel: false,
      confirmText: '我知道了'
    });
  },

  onBindPhone: function () {
    if (this.data.isPhoneAuthorized) {
      // 已授权 → 换号流程
      var self = this;
      wx.showModal({
        title: '更换手机号',
        content: '当前绑定：' + this.data.maskedPhone + '\n\n解绑后可重新绑定新号码，解绑期间数据同步功能将暂停。',
        confirmText: '解绑重绑',
        cancelText: '取消',

        success: function (res) {
          if (res.confirm) {
            // 调用解绑
            var app = getApp();
            app.callCloudFunction('user', { type: 'unbindPhone' }).then(function () {
              phoneAuth.onUnbind();
              self.loadPhoneAuthStatus();
              wx.showToast({ title: '已解绑', icon: 'success' });
              // 弹出重新绑定弹窗
              setTimeout(function () {
                var modal = self.selectComponent('#phone-auth-modal');
                if (modal) modal.show('c1_bind', {});
              }, 500);
            }).catch(function (err) {
              console.error('[mine] 解绑手机号失败:', err);
              wx.showToast({ title: '解绑失败', icon: 'none' });
            });
          }
        }
      });
    } else {
      // 未授权 → 弹出授权弹窗
      var modal = this.selectComponent('#phone-auth-modal');
      if (modal) modal.show('c1_bind', {});
    }
  },

  onAbout: function () {
    wx.showModal({
      title: "关于装明白",
      content: "装明白 - 你的装修陪伴着，从头到尾不糊涂，帮你验收避坑、跟踪进度、记好每一笔，装修路上不在迷茫焦虑！",
      showCancel: false,
    });
  },

  onFeedback: function () {
    wx.navigateTo({ url: "/pages/feedback/index" });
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
      title: "确认清除",
      content: "将清除「" + names.join("、") + "」的本地和云端数据，此操作不可恢复，确认继续？",
      confirmColor: "#ff6b35",
      success: function (res) {
        if (!res.confirm) return;

        // 收集要清的模块（用于 user_data 文档清空）
        var userDataModules = [];

        if (d.resetDetect) {
          var types = ['rough', 'second', 'partial', 'luxury'];
          for (var t = 0; t < types.length; t++) {
            wx.removeStorageSync(types[t] + "_checkResults");
            // 修复 bug：原代码重复删 _checkResults，应为 _checklist_results（验收结果汇总）
            var trades = ["水电", "防水", "瓦工", "木工", "油漆", "安装", "局部拆除", "成品保护", "原有设施评估", "墙面翻新", "灯具更换", "卫浴更换", "家具选购"];
            for (var i = 0; i < trades.length; i++) {
              wx.removeStorageSync(types[t] + '_checklist_results_' + trades[i]);
              wx.removeStorageSync(types[t] + '_checklist_report_' + trades[i]);
              // 同时清理旧版本错位的脏 key（migrateChecklistWrongKeys 的兜底）
              wx.removeStorageSync(types[t] + 'checklist_results_' + trades[i]);
            }
            wx.removeStorageSync(types[t] + '_latest_report');
            wx.removeStorageSync(types[t] + 'latest_report'); // 清理旧脏 key
            wx.removeStorageSync(types[t] + '_completedSubs');
            // 清自定义验收项
            var customTrades = ["水电", "防水", "瓦工", "木工", "油漆", "安装", "拆改", "保洁", "通风", "软装"];
            for (var ci = 0; ci < customTrades.length; ci++) {
              wx.removeStorageSync(types[t] + '_checklist_custom_' + customTrades[ci]);
            }
          }
          // 兼容旧版本无前缀的key
          wx.removeStorageSync("checkResults");
          var oldTrades = ["水电", "防水", "瓦工", "木工", "油漆", "安装"];
          for (var k = 0; k < oldTrades.length; k++) {
            wx.removeStorageSync("checklist_" + oldTrades[k]);
          }
          self.resetCloudData("checklist");
          userDataModules.push('checklist');
        }

        if (d.resetProgress) {
          wx.removeStorageSync("currentStage");
          wx.removeStorageSync("currentStageIndex");
          wx.removeStorageSync("currentSubIndex");
          // 清各 type 的进度字段（user_data 文档内的进度数据）
          var progTypes = ['rough', 'second', 'partial', 'luxury'];
          for (var pi = 0; pi < progTypes.length; pi++) {
            wx.removeStorageSync(progTypes[pi] + '_subStageStatus');
            wx.removeStorageSync(progTypes[pi] + '_subStageUpdatedAt');
            wx.removeStorageSync(progTypes[pi] + '_completedSubs');
            wx.removeStorageSync(progTypes[pi] + '_custom_subs');
          }
          self.resetCloudData("progress");
          userDataModules.push('progress');
        }

        if (d.resetBookkeeping) {
          var bkTypes = ['rough', 'second', 'partial', 'luxury'];
          for (var b = 0; b < bkTypes.length; b++) {
            wx.removeStorageSync(bkTypes[b] + "_bookkeepingRecords");
            wx.removeStorageSync(bkTypes[b] + "_bookkeepingSummary");
            // 按装修类型分键清理预算数据
            wx.removeStorageSync(bkTypes[b] + "_budgetData");
          }
          // 兼容旧版本
          wx.removeStorageSync("bookkeepingRecords");
          wx.removeStorageSync("bookkeepingSummary");
          wx.removeStorageSync("budgetData");
          self.resetCloudData("bookkeeping");
          self.resetCloudData("budget");
          userDataModules.push('bookkeeping');
        }

        // 关键修复：同步清空 user_data 文档中对应模块字段（避免云端旧数据下次被拉回本地）
        // sync.resetUserData 采用"清空标记"策略，将对应字段置为空对象
        if (userDataModules.length > 0) {
          self.resetUserDataDoc(userDataModules);
        }

        self.setData({ showResetPanel: false });
        wx.showToast({ title: "清除成功", icon: "success" });
        // 体验优化：清除后立即刷新页面档案字段（原需切 Tab 才更新）
        setTimeout(function () {
          if (!self._isUnloaded) self.loadLocalProfile();
        }, 500);
      },
    });
  },

  // 重置 user_data 文档中的指定模块字段（避免云端旧数据下次启动被拉回）
  resetUserDataDoc: function (modules) {
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === "local_dev_user" || app.globalData.cloudAvailable === false) return;

    app.callCloudFunction("sync", {
      action: "resetUserData",
      modules: modules
    }).then(function (res) {
      console.log("[resetUserDataDoc] user_data 文档已清空模块:", modules, res);
    }).catch(function (err) {
      console.log("[resetUserDataDoc] user_data 清空失败，标记待重试", err);
      // 失败时标记待同步，下次启动 retryPendingSync 会重试 pushAll
      // 但 pushAll 是 deepMerge，不会清空已删字段，所以这里需要单独标记
      wx.setStorageSync("_pending_reset", { modules: modules, ts: Date.now() });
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

  onShareAppMessage: function() {
    return {
      title: '「装明白」—— 装修避坑管家，一起装个家',
      path: '/pages/mine/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」—— 装修避坑管家，一起装个家',
      query: ''
    };
  }
});
