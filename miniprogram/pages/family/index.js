var auth = require("../../utils/auth.js");

Page({
  data: {
    loading: true,
    hasFamily: false,
    familyInfo: null,        // { family_id, name, invite_code, owner_openid, members, current_role }
    isOwner: false,
    currentOpenid: "",
    // 分享邀请路径参数（从分享卡片进入）
    inviteCode: "",
    // V1.14 历史数据合并
    mergeLoading: false,
    mergePreview: null,      // { stats, total_pending, budget_conflict }
    merging: false,
    // V1.14 家庭动态
    activities: []
  },

  onLoad: function (options) {
    // 从分享卡片进入时，options.code 是邀请码
    if (options && options.code) {
      var code = auth.normalizeInviteCode(options.code);
      if (auth.isValidInviteCode(code)) {
        // 跳转到加入页处理
        wx.redirectTo({
          url: "/pages/family/join?code=" + code
        });
        return;
      }
    }
    this._pendingPromptMerge = !!(options && options.prompt_merge);
    this.loadFamilyInfo();
  },

  onShow: function () {
    if (!this.data.inviteCode) {
      this.loadFamilyInfo();
    }
    // V1.14：进入家庭组管理页，记录查看时间戳（用于消除 mine 页红点）
    try { wx.setStorageSync("family_badge_ts", Date.now()); } catch (e) {}
  },

  // 拉取家庭组信息
  loadFamilyInfo: function () {
    var self = this;
    var app = getApp();

    if (!app.globalData.openid || app.globalData.openid === "local_dev_user") {
      self.setData({ loading: false });
      return;
    }

    self.setData({ loading: true });
    app.callCloudFunction("user", { type: "getFamilyInfo" }).then(function (res) {
      if (res.code === 0) {
        if (res.data) {
          var info = res.data;
          self.setData({
            loading: false,
            hasFamily: true,
            familyInfo: info,
            isOwner: info.current_role === auth.FAMILY_ROLE.OWNER,
            currentOpenid: info.current_openid
          });
          // V1.14：加载合并预览 + 家庭动态
          self.loadMergePreview();
          self.loadActivities();
          // V1.14：从 join 页跳转过来时，触发合并引导
          if (self._pendingPromptMerge) {
            self._pendingPromptMerge = false;
            setTimeout(function () {
              self.promptMergeAfterJoin();
            }, 500);
          }
        } else {
          self.setData({
            loading: false,
            hasFamily: false,
            familyInfo: null,
            isOwner: false,
            mergePreview: null,
            activities: []
          });
        }
      } else {
        self.setData({ loading: false });
        wx.showToast({ title: res.msg || "加载失败", icon: "none" });
      }
    }).catch(function () {
      self.setData({ loading: false });
      wx.showToast({ title: "网络异常", icon: "none" });
    });
  },

  // V1.14：加载历史数据合并预览
  loadMergePreview: function () {
    var self = this;
    self.setData({ mergeLoading: true });
    getApp().callCloudFunction("user", { type: "getMergePreview" }).then(function (res) {
      self.setData({ mergeLoading: false });
      if (res.code === 0 && res.data) {
        self.setData({ mergePreview: res.data });
      }
    }).catch(function () {
      self.setData({ mergeLoading: false });
    });
  },

  // V1.14：加载家庭动态
  loadActivities: function () {
    var self = this;
    getApp().callCloudFunction("user", { type: "getFamilyActivities" }).then(function (res) {
      if (res.code === 0 && res.data && res.data.activities) {
        var activities = res.data.activities.map(function (a) {
          a.timeText = self.formatActivityTime(a.timestamp);
          return a;
        });
        self.setData({ activities: activities });
      }
    }).catch(function () {});
  },

  // V1.14：格式化动态时间
  formatActivityTime: function (timestamp) {
    if (!timestamp) return "";
    var now = Date.now();
    var diff = now - timestamp;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " 小时前";
    if (diff < 604800000) return Math.floor(diff / 86400000) + " 天前";
    var d = new Date(timestamp);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日";
  },

  // V1.14：执行历史数据合并
  onMergeHistory: function () {
    var self = this;
    var preview = this.data.mergePreview;
    if (!preview || preview.total_pending === 0) return;

    var budgetConflict = preview.budget_conflict;
    var budgetChoice = "";

    // 有预算冲突时先让用户选择
    var doMerge = function (choice) {
      budgetChoice = choice;
      wx.showModal({
        title: "确认合并",
        content: "合并后你的历史数据将与家庭成员共享，确定继续？",
        success: function (res) {
          if (!res.confirm) return;
          self.executeMerge(budgetChoice);
        }
      });
    };

    if (budgetConflict) {
      wx.showActionSheet({
        itemList: [
          "使用家庭组预算（¥" + budgetConflict.family_budget + "）",
          "用我的预算覆盖（¥" + budgetConflict.my_total_budget + "）"
        ],
        success: function (res) {
          doMerge(res.tapIndex === 0 ? "family" : "mine");
        },
        fail: function () {
          // 用户取消
        }
      });
    } else {
      doMerge("");
    }
  },

  // V1.14：实际执行合并
  executeMerge: function (budgetChoice) {
    var self = this;
    if (this.data.merging) return;
    this.setData({ merging: true });
    wx.showLoading({ title: "合并中...", mask: true });
    getApp().callCloudFunction("user", {
      type: "mergeHistoryToFamily",
      budget_choice: budgetChoice
    }).then(function (res) {
      wx.hideLoading();
      self.setData({ merging: false });
      if (res.code === 0) {
        var stats = res.data.stats || {};
        var parts = [];
        if (stats.bookkeeping > 0) parts.push(stats.bookkeeping + " 条记账");
        if (stats.inspirations > 0) parts.push(stats.inspirations + " 张灵感图");
        if (stats.workers > 0) parts.push(stats.workers + " 个工人");
        if (stats.todos > 0) parts.push(stats.todos + " 条待办");
        if (stats.budgets > 0) parts.push("预算");
        var msg = parts.length > 0 ? ("已合并 " + parts.join("、")) : "合并完成";
        wx.showToast({ title: msg, icon: "none", duration: 2500 });
        // 刷新预览 + 动态
        self.loadMergePreview();
        self.loadActivities();
        // 重新拉取云端数据（共享范围扩大了）
        getApp().pullCloudData();
      } else {
        wx.showModal({ title: "合并失败", content: res.msg || "请重试", showCancel: false });
      }
    }).catch(function () {
      wx.hideLoading();
      self.setData({ merging: false });
      wx.showToast({ title: "网络异常", icon: "none" });
    });
  },

  // 显示创建家庭组弹窗（用原生 showModal editable，规避 view+input 层级冲突）
  onShowCreate: function () {
    var self = this;
    wx.showModal({
      title: "创建家庭组",
      content: "",
      editable: true,
      placeholderText: "如：我家、王先生家",
      confirmText: "创建",
      cancelText: "取消",
      success: function (res) {
        if (!res.confirm) return;
        var name = (res.content || "").trim();
        if (!name) name = "我的家庭";
        self.doCreateFamily(name);
      }
    });
  },

  // 执行创建家庭组
  doCreateFamily: function (name) {
    var self = this;
    wx.showLoading({ title: "创建中...", mask: true });
    getApp().callCloudFunction("user", {
      type: "createFamily",
      name: name
    }).then(function (res) {
      wx.hideLoading();
      if (res.code === 0) {
        // 更新 globalData
        getApp().updateFamilyState(res.data.family_id, res.data.role);
        wx.showToast({ title: "创建成功", icon: "success" });
        self.loadFamilyInfo();
        // V1.14：创建成功后引导合并历史数据
        setTimeout(function () {
          self.promptMergeAfterJoin();
        }, 1500);
      } else {
        wx.showModal({ title: "创建失败", content: res.msg || "请重试", showCancel: false });
      }
    }).catch(function () {
      wx.hideLoading();
      wx.showToast({ title: "网络异常", icon: "none" });
    });
  },

  // V1.14：创建/加入成功后弹窗引导合并
  promptMergeAfterJoin: function () {
    var self = this;
    // 先加载预览，有数据才弹窗
    self.setData({ mergeLoading: true });
    getApp().callCloudFunction("user", { type: "getMergePreview" }).then(function (res) {
      self.setData({ mergeLoading: false });
      if (res.code === 0 && res.data) {
        self.setData({ mergePreview: res.data });
        if (res.data.total_pending > 0) {
          // 有待合并数据，弹窗引导
          wx.showModal({
            title: "合并历史数据",
            content: "你有 " + res.data.total_pending + " 条历史数据（记账/工人/灵感图等），是否合并到家庭组与成员共享？",
            confirmText: "立即合并",
            cancelText: "稍后再说",
            success: function (modalRes) {
              if (modalRes.confirm) {
                self.onMergeHistory();
              }
            }
          });
        }
      }
    }).catch(function () {
      self.setData({ mergeLoading: false });
    });
  },

  // 跳转到加入页
  onJoinFamily: function () {
    wx.navigateTo({ url: "/pages/family/join" });
  },

  // 复制邀请码
  onCopyCode: function () {
    var code = this.data.familyInfo && this.data.familyInfo.invite_code;
    if (!code) return;
    wx.setClipboardData({
      data: code,
      success: function () {
        wx.showToast({ title: "邀请码已复制", icon: "success" });
      }
    });
  },

  // 重新生成邀请码
  onRegenerateCode: function () {
    var self = this;
    wx.showModal({
      title: "重新生成邀请码",
      content: "旧邀请码将立即失效，确定重新生成？",
      success: function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: "生成中...", mask: true });
        getApp().callCloudFunction("user", { type: "regenerateInviteCode" }).then(function (r) {
          wx.hideLoading();
          if (r.code === 0) {
            wx.showToast({ title: "已更新", icon: "success" });
            self.loadFamilyInfo();
          } else {
            wx.showModal({ title: "失败", content: r.msg, showCancel: false });
          }
        }).catch(function () {
          wx.hideLoading();
          wx.showToast({ title: "网络异常", icon: "none" });
        });
      }
    });
  },

  // 点击成员条目
  onMemberTap: function (e) {
    var isSelf = e.currentTarget.dataset.isSelf;
    if (isSelf) {
      // 点击自己的条目跳转到我的页设置昵称/头像
      wx.switchTab({
        url: "/pages/mine/index",
        fail: function () {
          wx.navigateTo({ url: "/pages/mine/index" });
        }
      });
    }
  },

  // 移除成员
  onRemoveMember: function (e) {
    var self = this;
    var memberOpenid = e.currentTarget.dataset.openid;
    var memberName = e.currentTarget.dataset.name || "该成员";
    if (!memberOpenid) return;

    wx.showModal({
      title: "移除成员",
      content: "确定将「" + memberName + "」移出家庭组？该成员创建的数据将回归其个人账户。",
      confirmColor: "#e64340",
      success: function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: "移除中...", mask: true });
        getApp().callCloudFunction("user", {
          type: "removeMember",
          member_openid: memberOpenid
        }).then(function (r) {
          wx.hideLoading();
          if (r.code === 0) {
            wx.showToast({ title: "已移除", icon: "success" });
            self.loadFamilyInfo();
          } else {
            wx.showModal({ title: "失败", content: r.msg, showCancel: false });
          }
        }).catch(function () {
          wx.hideLoading();
          wx.showToast({ title: "网络异常", icon: "none" });
        });
      }
    });
  },

  // 退出家庭组
  onLeaveFamily: function () {
    var self = this;
    wx.showModal({
      title: "退出家庭组",
      content: "退出后，你创建的数据将回归个人账户，不再与家庭成员共享。确定退出？",
      confirmColor: "#e64340",
      success: function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: "退出中...", mask: true });
        getApp().callCloudFunction("user", { type: "leaveFamily" }).then(function (r) {
          wx.hideLoading();
          if (r.code === 0) {
            getApp().updateFamilyState("", "");
            wx.showToast({ title: "已退出", icon: "success" });
            self.loadFamilyInfo();
          } else {
            wx.showModal({ title: "失败", content: r.msg, showCancel: false });
          }
        }).catch(function () {
          wx.hideLoading();
          wx.showToast({ title: "网络异常", icon: "none" });
        });
      }
    });
  },

  // 解散家庭组
  onDismissFamily: function () {
    var self = this;
    wx.showModal({
      title: "解散家庭组",
      content: "解散后所有成员将被移出，各自创建的数据回归个人账户。此操作不可恢复，确定解散？",
      confirmColor: "#e64340",
      success: function (res) {
        if (!res.confirm) return;
        // 二次确认
        wx.showModal({
          title: "再次确认",
          content: "真的要解散家庭组吗？",
          confirmColor: "#e64340",
          success: function (res2) {
            if (!res2.confirm) return;
            wx.showLoading({ title: "解散中...", mask: true });
            getApp().callCloudFunction("user", { type: "dismissFamily" }).then(function (r) {
              wx.hideLoading();
              if (r.code === 0) {
                getApp().updateFamilyState("", "");
                wx.showToast({ title: "已解散", icon: "success" });
                self.loadFamilyInfo();
              } else {
                wx.showModal({ title: "失败", content: r.msg, showCancel: false });
              }
            }).catch(function () {
              wx.hideLoading();
              wx.showToast({ title: "网络异常", icon: "none" });
            });
          }
        });
      }
    });
  },

  // 分享家庭组邀请
  onShareAppMessage: function () {
    var info = this.data.familyInfo;
    if (!info) {
      return { title: "装明白 - 装修陪伴助手", path: "/pages/progress/index" };
    }
    return {
      title: "快来一起管理我们的装修进度！" + info.name + " 邀请你加入家庭组",
      path: "/pages/family/index?code=" + info.invite_code,
      imageUrl: "" // 使用默认截图
    };
  }
});
