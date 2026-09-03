/**
 * 知识库下载功能配置文件
 *
 * 当前状态：
 *   ✅ PDF 文件已上传阿里云 OSS（bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/）
 *   ✅ 支付方式为普通微信支付（JSAPI支付，非虚拟支付）
 *      装修资料包属于数字内容售卖，走 wx.requestPayment，不走 wx.requestVirtualPayment
 *   ✅ 微信支付商户号已配置（云函数环境变量）
 *   ⏸ 模拟支付已关闭（MOCK_PAYMENT_ENABLED=false）
 *   ✅ 付费下载已开启（PAID_DOWNLOAD_ENABLED=true）
 *
 * 商户号/证书/密钥在云函数环境变量中配置（不暴露到前端代码）：
 *   WXPAY_MCH_ID / WXPAY_SERIAL_NO / WXPAY_PRIVATE_KEY / WXPAY_API_V3_KEY
 *   云函数 createVirtualPaymentOrder / verifyVirtualPayment 自动读取
 */

module.exports = {
  // ===== 微信普通支付（JSAPI支付，非虚拟支付）=====
  // 前端无需配置商户号，支付参数由云函数生成
  // 商户号/证书/密钥在云函数环境变量中配置，不暴露到前端代码

  // ===== 功能开关 =====
  FEATURE_SWITCH: {
    PAID_DOWNLOAD_ENABLED: true,   // 付费下载已开启
    AD_UNLOCK_ENABLED: false       // 激励广告已移除，固定 false
  },

  // ===== 模拟支付模式（已关闭，仅开发测试用）=====
  MOCK_PAYMENT_ENABLED: false,

  // ===== 下载功能已开放 =====
  // true：下载按钮灰掉、不显示价格、不响应点击
  // false：恢复正常付费下载流程
  DOWNLOAD_COMING_SOON: false
};
