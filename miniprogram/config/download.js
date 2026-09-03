/**
 * 知识库下载功能配置文件
 *
 * 当前状态：
 *   ✅ PDF 文件已上传阿里云 OSS（bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/）
 *   ✅ 支付方式已改为普通微信支付（JSAPI支付，非虚拟支付）
 *      装修资料包属于数字内容售卖，走 wx.requestPayment，不走 wx.requestVirtualPayment
 *   ⏸ 微信支付商户号待配置（PAID_DOWNLOAD_ENABLED=false）
 *   ⏸ 模拟支付已关闭（MOCK_PAYMENT_ENABLED=false）
 *   🔒 下载功能已暂时关闭（DOWNLOAD_COMING_SOON=true）
 *       商户号申请中，按钮灰掉不显示价格
 *       商户号申请完成后：改 DOWNLOAD_COMING_SOON=false 并按下方步骤开通
 *
 * 待微信支付商户号开通后，需完成：
 *   1. 在微信支付商户平台 pay.weixin.qq.com 获取：
 *      - 商户号 mchid（10位数字）
 *      - 商户API证书（apiclient_key.pem 私钥 + 证书序列号）
 *      - APIv3密钥（32位字符串）
 *   2. 在云开发控制台 → 云函数 → 环境变量 中设置：
 *      WXPAY_MCH_ID      = 商户号
 *      WXPAY_SERIAL_NO   = 证书序列号
 *      WXPAY_PRIVATE_KEY  = apiclient_key.pem 的完整PEM内容
 *      WXPAY_API_V3_KEY   = APIv3密钥
 *      WXPAY_NOTIFY_URL   = 支付回调地址（可选，不设靠客户端主动查询）
 *      （云函数 createVirtualPaymentOrder / verifyVirtualPayment 自动读取，无需改代码）
 *   3. 将 FEATURE_SWITCH.PAID_DOWNLOAD_ENABLED 改为 true
 *   4. 将 DOWNLOAD_COMING_SOON 改为 false（恢复价格显示和下载按钮）
 */

module.exports = {
  // ===== 微信普通支付（JSAPI支付，非虚拟支付）=====
  // 前端无需配置商户号，支付参数由云函数生成
  // 商户号/证书/密钥在云函数环境变量中配置，不暴露到前端代码

  // ===== 功能开关 =====
  FEATURE_SWITCH: {
    PAID_DOWNLOAD_ENABLED: false,
    AD_UNLOCK_ENABLED: false  // 激励广告已移除，固定 false
  },

  // ===== 模拟支付模式（已关闭，仅开发测试用）=====
  MOCK_PAYMENT_ENABLED: false,

  // ===== 下载功能即将开放（商户号申请中）=====
  // true：下载按钮灰掉、不显示价格、不响应点击
  // false：恢复正常付费下载流程（需同时 PAID_DOWNLOAD_ENABLED=true）
  DOWNLOAD_COMING_SOON: true
};
