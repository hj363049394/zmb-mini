/**
 * 知识库下载功能配置文件
 *
 * ⚠️ 上线前必须替换以下配置项为正式值：
 *   1. REWARDED_AD_UNIT_ID  —— 激励视频广告单元 ID（小程序后台「流量主」创建）
 *   2. VIRTUAL_PAYMENT.OFFER_ID  —— 虚拟支付 OfferId（小程序后台「支付与交易 → 虚拟支付」获取）
 *   3. 云函数 createVirtualPaymentOrder 中的 APP_KEY —— 虚拟支付 AppKey
 *
 * 配置项说明见各字段注释。
 */

module.exports = {
  // ===== 激励视频广告 =====
  // 在小程序后台「流量主 → 广告位管理」创建激励视频广告位后获取
  // 格式：adunit-xxxxxxxxxxxxxxxx
  REWARDED_AD_UNIT_ID: 'adunit-xxxxxxxxxxxxxxxxxx',

  // 每用户每日最大广告观看次数（与云函数 recordAdUnlock 中 DAILY_AD_LIMIT 保持一致）
  DAILY_AD_LIMIT: 5,

  // ===== 微信虚拟支付 =====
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
    // 付费下载总开关
    PAID_DOWNLOAD_ENABLED: true,
    // 广告解锁总开关
    AD_UNLOCK_ENABLED: true
  }
};
