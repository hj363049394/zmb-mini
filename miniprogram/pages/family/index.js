var auth = require("../../utils/auth.js");

Page({
  data: {
    loading: true,
    hasFamily: false,
    familyInfo: null,        // { family_id, name, invite_code, owner_openid, members, current_role }
    isOwner: false,
    currentOpenid: "",
    showCreatePanel: false,
    createName: "",
    // 分享邀请路径参数（从分享卡片进入）
    inviteCode: ""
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
    this.loadFamilyInfo();
  },

  onShow: function () {
    if (!this.data.inviteCode) {
      this.loadFamilyInfo();
    }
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
        } else {
          self.setData({
            loading: false,
            hasFamily: false,
            familyInfo: null,
            isOwner: false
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

  // 显示创建家庭组面板
  onShowCreate: function () {
    this.setData({ showCreatePanel: true, createName: "" });
  },

  onHideCreate: function () {
    this.setData({ showCreatePanel: false });
  },

  onNameInput: function (e) {
    this.setData({ createName: e.detail.value });
  },

  // 创建家庭组
  onCreateFamily: function () {
    var self = this;
    var name = (this.data.createName || "").trim();
    if (!name) name = "我的家庭";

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
        self.setData({ showCreatePanel: false });
        self.loadFamilyInfo();
      } else {
        wx.showModal({ title: "创建失败", content: res.msg || "请重试", showCancel: false });
      }
    }).catch(function () {
      wx.hideLoading();
      wx.showToast({ title: "网络异常", icon: "none" });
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
