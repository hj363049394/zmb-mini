var auth = require("../../utils/auth.js");

Page({
  data: {
    code: "",              // 用户输入的邀请码
    inputCode: "",         // 输入框分格显示
    loading: false,
    hasFamily: false       // 用户是否已加入家庭组（前置校验）
  },

  onLoad: function (options) {
    // 从分享卡片进入时，预填邀请码
    if (options && options.code) {
      var code = auth.normalizeInviteCode(options.code);
      if (auth.isValidInviteCode(code)) {
        this.setData({
          code: code,
          inputCode: this.formatCode(code)
        });
      }
    }
    // 校验是否已加入家庭组
    var app = getApp();
    if (app.globalData.family_id) {
      this.setData({ hasFamily: true });
    }
  },

  // 分格显示（6 位邀请码每位一格）
  formatCode: function (code) {
    if (!code) return "";
    var arr = code.split("");
    return arr.join(" ");
  },

  onCodeInput: function (e) {
    var raw = auth.normalizeInviteCode(e.detail.value);
    // 限制 6 位
    if (raw.length > 6) raw = raw.slice(0, 6);
    this.setData({
      code: raw,
      inputCode: this.formatCode(raw)
    });
  },

  // 加入家庭组（带二次确认）
  onJoin: function () {
    var self = this;
    var code = this.data.code;

    if (this.data.hasFamily) {
      wx.showModal({
        title: "已加入家庭组",
        content: "你已在一个家庭组中，请先退出后再加入新的家庭组",
        showCancel: false,
        confirmText: "返回",
        success: function () {
          wx.navigateBack();
        }
      });
      return;
    }

    if (!auth.isValidInviteCode(code)) {
      wx.showToast({ title: "邀请码格式不正确", icon: "none" });
      return;
    }

    // 二次确认
    wx.showModal({
      title: "加入家庭组",
      content: "加入后，你的装修数据将与家庭成员共享。确定加入？",
      success: function (res) {
        if (!res.confirm) return;
        self.doJoin(code);
      }
    });
  },

  doJoin: function (code) {
    var self = this;
    self.setData({ loading: true });
    wx.showLoading({ title: "加入中...", mask: true });

    getApp().callCloudFunction("user", {
      type: "joinFamily",
      invite_code: code
    }).then(function (res) {
      wx.hideLoading();
      self.setData({ loading: false });
      if (res.code === 0) {
        // 更新 globalData + 触发数据重拉
        getApp().updateFamilyState(res.data.family_id, res.data.role);
        wx.showModal({
          title: "加入成功",
          content: "已加入「" + res.data.name + "」家庭组。是否合并你的历史数据与成员共享？",
          confirmText: "立即合并",
          cancelText: "稍后再说",
          success: function (modalRes) {
            if (modalRes.confirm) {
              // 跳转到家庭组管理页并触发合并引导
              wx.redirectTo({
                url: "/pages/family/index?prompt_merge=1"
              });
            } else {
              wx.redirectTo({ url: "/pages/family/index" });
            }
          }
        });
      } else {
        wx.showModal({
          title: "加入失败",
          content: res.msg || "请检查邀请码是否正确",
          showCancel: false
        });
      }
    }).catch(function () {
      wx.hideLoading();
      self.setData({ loading: false });
      wx.showToast({ title: "网络异常", icon: "none" });
    });
  },

  // 返回
  onBack: function () {
    wx.navigateBack();
  }
});
