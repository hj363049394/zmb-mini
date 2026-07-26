/**
 * 知识库下载功能配置文件
 *
 * 当前状态：
 *   ✅ 激励视频广告已配置（adunit-a0f4432a071b4f03）→ 已关闭
 *   ✅ PDF 文件已上传阿里云 OSS（bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/）
 *   ⏸ 虚拟支付待配置（OfferId/AppKey 暂为默认值，PAID_DOWNLOAD_ENABLED=false）
 *   🧪 模拟支付已启用（MOCK_PAYMENT_ENABLED=true，开发测试用）
 *
 * 待虚拟支付开通后，需完成：
 *   1. 替换下方 VIRTUAL_PAYMENT.OFFER_ID 为真实 OfferId
 *   2. 替换 cloudfunctions/createVirtualPaymentOrder/index.js 中 OFFER_ID 和 APP_KEY
 *   3. 替换 cloudfunctions/verifyVirtualPayment/index.js 中 APP_KEY
 *   4. 将 FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED 改为 true
 *   5. 将 MOCK_PAYMENT_ENABLED 改为 false
 */

module.exports = {
  // ===== 激励视频广告（已关闭）=====
  // 在小程序后台「流量主 → 广告位管理」创建激励视频广告位后获取
  REWARDED_AD_UNIT_ID: 'adunit-a0f4432a071b4f03',

  // 每用户每日最大广告观看次数（与云函数 recordAdUnlock 中 DAILY_AD_LIMIT 保持一致）
  DAILY_AD_LIMIT: 5,

  // ===== 微信虚拟支付（待开通，当前为默认值）=====
  VIRTUAL_PAYMENT: {
    OFFER_ID: '0000000000',
    ENV: 0,           // 0=正式环境，1=沙箱环境
    MODE: 'normal_goods',
    CURRENCY_TYPE: 1
  },

  // ===== 功能开关 =====
  FEATURE_SWITCH: {
    // 付费下载总开关（虚拟支付开通前设为 false，隐藏付费入口）
    PAID_DOWNLOAD_ENABLED: false,
    // 广告解锁总开关（已移除激励广告）
    AD_UNLOCK_ENABLED: false
  },

  // ===== 模拟支付模式（仅开发/测试环境使用）=====
  // 主体变更前无法使用 wx.requestVirtualPayment，开启此开关后：
  //   - 付费按钮正常显示
  //   - 点击后弹出确认框模拟支付
  //   - 确认后直接调用 createDownloadUrl（unlockType: 'mock'）跳过支付校验
  //   - 下载完成后不写入 purchase_records
  // ⚠️ 主体变更后务必改为 false
  MOCK_PAYMENT_ENABLED: true
};
