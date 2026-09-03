/**
 * 知识库下载功能配置文件
 *
 * 当前状态：
 *   ✅ 激励视频广告已配置（adunit-a0f4432a071b4f03）→ 已关闭
 *   ✅ PDF 文件已上传阿里云 OSS（bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/）
 *   ⏸ 虚拟支付待配置（OfferId/AppKey 暂为默认值，PAID_DOWNLOAD_ENABLED=false）
 *   ⏸ 模拟支付已关闭（MOCK_PAYMENT_ENABLED=false，主体已变更为企业）
 *   🔒 下载功能已暂时关闭（DOWNLOAD_COMING_SOON=true）
 *       商户号申请中，按钮灰掉不显示价格，提示"即将开放"
 *       商户号申请完成后：改 DOWNLOAD_COMING_SOON=false 并按下方步骤开通
 *
 * 待虚拟支付开通后，需完成：
 *   1. 替换下方 VIRTUAL_PAYMENT.OFFER_ID 为真实 OfferId（前端必须硬编码，无法读环境变量）
 *   2. 在云开发控制台 → 云函数 → 环境变量 中设置：
 *      VIRTUAL_PAYMENT_OFFER_ID = 你的 OfferId
 *      VIRTUAL_PAYMENT_APP_KEY  = 你的 AppKey（32位签名密钥）
 *      （云函数 createVirtualPaymentOrder / verifyVirtualPayment 自动读取，无需改代码）
 *   3. 将 FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED 改为 true
 *   4. 将 DOWNLOAD_COMING_SOON 改为 false（恢复价格显示和下载按钮）
 */

module.exports = {
  // ===== 激励视频广告（已关闭）=====
  REWARDED_AD_UNIT_ID: 'adunit-a0f4432a071b4f03',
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
    PAID_DOWNLOAD_ENABLED: false,
    AD_UNLOCK_ENABLED: false
  },

  // ===== 模拟支付模式（已关闭）=====
  MOCK_PAYMENT_ENABLED: false,

  // ===== 下载功能即将开放（商户号申请中）=====
  // true：下载按钮灰掉、不显示价格、点击提示"即将开放"
  // false：恢复正常付费下载流程（需同时 PAID_DOWNLOAD_ENABLED=true）
  DOWNLOAD_COMING_SOON: true
};
