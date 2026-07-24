/**
 * 知识库下载功能配置文件
 *
 * 当前状态：
 *   ✅ 激励视频广告已配置（adunit-a0f4432a071b4f03）
 *   ⏸ 虚拟支付待配置（OfferId/AppKey 暂为默认值，PAID_DOWNLOAD_ENABLED=false）
 *
 * 待虚拟支付开通后，需完成：
 *   1. 替换下方 VIRTUAL_PAYMENT.OFFER_ID 为真实 OfferId
 *   2. 替换 cloudfunctions/createVirtualPaymentOrder/index.js 中 OFFER_ID 和 APP_KEY
 *   3. 替换 cloudfunctions/verifyVirtualPayment/index.js 中 APP_KEY
 *   4. 将 FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED 改为 true
 */

module.exports = {
  // ===== 激励视频广告 =====
  // 在小程序后台「流量主 → 广告位管理」创建激励视频广告位后获取
  REWARDED_AD_UNIT_ID: 'adunit-a0f4432a071b4f03',

  // 每用户每日最大广告观看次数（与云函数 recordAdUnlock 中 DAILY_AD_LIMIT 保持一致）
  DAILY_AD_LIMIT: 5,

  // ===== 微信虚拟支付（待开通，当前为默认值）=====
  VIRTUAL_PAYMENT: {
    // OfferId：在小程序后台「支付与交易 → 虚拟支付 → 开发配置」获取
    OFFER_ID: '0000000000',

    // 支付环境：0=正式环境，1=沙箱环境（开发测试用）
    ENV: 0,

    // 商品模式：
    //   'short_series_goods' —— 小短剧商品（按次付费）
    //   'normal_goods'       —— 普通虚拟商品
    MODE: 'normal_goods',

    // 货币类型：1=人民币（分）
    CURRENCY_TYPE: 1
  },

  // ===== 功能开关（审核期间可临时关闭）=====
  FEATURE_SWITCH: {
    // 付费下载总开关（虚拟支付开通前设为 false，隐藏付费入口）
    PAID_DOWNLOAD_ENABLED: false,
    // 广告解锁总开关
    AD_UNLOCK_ENABLED: true
  }
};
