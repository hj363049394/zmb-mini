// 手机号授权弹窗组件
// 支持两种模式：
//   - 模拟模式（MOCK_PHONE_AUTH_ENABLED=true）：确认框模拟获取手机号
//   - 正式模式（MOCK_PHONE_AUTH_ENABLED=false）：wx.getPhoneNumber 真实授权
// 开关位于 config/phone-auth.js → MOCK_PHONE_AUTH_ENABLED

var phoneAuthConfig = require('../../config/phone-auth.js');
var phoneAuth = require('../../utils/phone-auth.js');

Component({
  data: {
    showModal: false,
    mockMode: false,
    authorizing: false,
    sceneKey: '',
    message: ''
  },

  methods: {
    /**
     * 展示弹窗
     * @param {string} sceneKey 场景 key
     * @param {object} sceneData 动态数据
     * @returns {boolean} 是否真正展示（false 表示已展示被跳过）
     */
    show: function (sceneKey, sceneData) {
      // 如果弹窗已展示，不覆盖（避免 A 类被同时调用的 B 类覆盖）
      if (this.data.showModal) return false;
      var message = phoneAuth.generateMessage(sceneKey, sceneData);
      this.setData({
        showModal: true,
        mockMode: !!phoneAuthConfig.MOCK_PHONE_AUTH_ENABLED,
        sceneKey: sceneKey,
        message: message
      });
      return true;
    },

    hide: function () {
      this.setData({ showModal: false, authorizing: false });
    },

    onMaskTap: function () {
      // 点击遮罩等同于"稍后"，记录拒绝（仅 B 类场景）
      this.onReject();
    },
    noop: function () {},

    // ===== 模拟模式：确认框模拟获取手机号 =====
    onMockAuth: function () {
      if (this.data.authorizing) return;
      this.setData({ authorizing: true });

      var self = this;
      wx.showModal({
        title: '模拟获取手机号',
        content: '【测试模式】\n模拟获取手机号：' + phoneAuthConfig.MOCK_MASKED_PHONE + '\n\n（主体变更前模拟授权，实际不获取真实号码）',
        confirmText: '确认绑定',
        cancelText: '取消',
        success: function (modalRes) {
          if (modalRes.confirm) {
            // 调用云函数绑定手机号（mock 模式）
            self.callBindPhone({
              mockMode: true,
              phone: phoneAuthConfig.MOCK_PHONE,
              maskedPhone: phoneAuthConfig.MOCK_MASKED_PHONE
            });
          } else {
            self.setData({ authorizing: false });
          }
        }
      });
    },

    // ===== 正式模式：wx.getPhoneNumber 回调 =====
    onGetPhoneNumber: function (e) {
      if (this.data.authorizing) return;

      if (e.detail.errMsg && e.detail.errMsg.indexOf('ok') > -1) {
        // 用户同意授权，获取到 code
        this.setData({ authorizing: true });
        this.callBindPhone({
          mockMode: false,
          code: e.detail.code
        });
      } else {
        // 用户拒绝
        this.onReject();
      }
    },

    // ===== 调用云函数绑定手机号 =====
    callBindPhone: function (params) {
      var self = this;
      var app = getApp();

      app.callCloudFunction('user', {
        type: 'bindPhone',
        mockMode: params.mockMode || false,
        code: params.code || '',
        phone: params.phone || '',
        maskedPhone: params.maskedPhone || ''
      }).then(function (res) {
        if (res && res.success) {
          // 授权成功，更新状态
          phoneAuth.onAuthorized(res.maskedPhone || params.maskedPhone);
          self.setData({ authorizing: false, showModal: false });
          wx.showToast({ title: '绑定成功', icon: 'success' });
          // 触发绑定成功回调，通知父页面刷新状态
          self.triggerEvent('bindsuccess');
        } else {
          self.setData({ authorizing: false });
          wx.showToast({ title: (res && res.message) || '绑定失败', icon: 'none' });
        }
      }).catch(function (err) {
        console.error('[phone-auth-modal] 绑定手机号失败:', err);
        self.setData({ authorizing: false });
        wx.showToast({ title: '网络异常，绑定失败', icon: 'none' });
      });
    },

    // ===== 用户点击"稍后"或拒绝 =====
    onReject: function () {
      // 仅 B 类场景记录拒绝（A 类首次触发不记录，B_hint 无冷却，C 类用户主动触发不记录）
      // 通过 phoneAuth 模块的 findScene 查找场景（避免 SCENES 属性名大小写不匹配）
      var sceneKey = this.data.sceneKey;
      var scene = null;
      var scenes = phoneAuthConfig.SCENES;
      for (var name in scenes) {
        if (scenes.hasOwnProperty(name) && scenes[name].key === sceneKey) {
          scene = scenes[name];
          break;
        }
      }
      if (scene && scene.type === 'B') {
        phoneAuth.recordReject();
      }
      this.hide();
    },

    onLater: function () {
      this.onReject();
    }
  }
});
