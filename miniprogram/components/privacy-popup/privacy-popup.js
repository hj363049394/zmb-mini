Component({
  data: {
    showPrivacy: false
  },

  lifetimes: {
    attached: function() {
      var that = this;
      // 监听隐私授权需要事件
      if (wx.onNeedPrivacyAuthorization) {
        wx.onNeedPrivacyAuthorization(function(resolve, eventInfo) {
          console.log('触发隐私授权，需要授权的接口：', eventInfo);
          that._privacyResolve = resolve;
          that.setData({ showPrivacy: true });
        });
      }
    }
  },

  methods: {
    // 同意隐私授权
    handleAgree: function(e) {
      this.setData({ showPrivacy: false });
      if (this._privacyResolve) {
        this._privacyResolve({ buttonId: e.detail.buttonId, event: 'agree' });
        this._privacyResolve = null;
      }
    },

    // 拒绝隐私授权
    handleDisagree: function() {
      this.setData({ showPrivacy: false });
      if (this._privacyResolve) {
        this._privacyResolve({ event: 'disagree' });
        this._privacyResolve = null;
      }
      wx.showToast({ title: '需要同意隐私协议才能使用该功能', icon: 'none' });
    }
  }
});
