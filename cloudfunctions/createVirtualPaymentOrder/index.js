const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

// ===== 虚拟支付配置（从云开发环境变量读取，避免密钥泄露到代码仓库）=====
// 在云开发控制台 → 云函数 → 环境变量 中设置：
//   VIRTUAL_PAYMENT_OFFER_ID = 你的 OfferId
//   VIRTUAL_PAYMENT_APP_KEY  = 你的 AppKey（32位签名密钥）
// OfferId：小程序后台「支付与交易 → 虚拟支付 → 开发配置」获取
var OFFER_ID = process.env.VIRTUAL_PAYMENT_OFFER_ID || '0000000000'
// AppKey：虚拟支付签名密钥，小程序后台「支付与交易 → 虚拟支付 → 开发配置」获取
var APP_KEY = process.env.VIRTUAL_PAYMENT_APP_KEY || 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
// 支付环境：0=正式，1=沙箱
var PAY_ENV = 0

/**
 * 创建虚拟支付订单
 * 入参：{ productId, productName, amount }
 *   amount 单位：分（元 * 100）
 * 出参：{ success, orderId, paymentParams: { signData, signature, mode } }
 *
 * 虚拟支付签名规则（微信官方）：
 *   signData 是一个 JSON 字符串，包含 offerId、buyQuantity、coinType、outTradeNo 等字段
 *   signature = HMAC-SHA256(signData, APP_KEY)，然后 Base64 编码
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  if (!openid) {
    return { success: false, message: '用户未登录' }
  }

  var productId = event.productId
  var productName = event.productName || ''
  var amount = event.amount // 单位：分

  if (!productId) {
    return { success: false, message: '缺少 productId' }
  }
  if (!amount || amount <= 0) {
    return { success: false, message: '金额异常' }
  }

  // 生成商户订单号（唯一）
  var outTradeNo = 'KB' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase()

  // 1. 写入订单记录（待支付状态）
  var orderId = ''
  try {
    var orderRes = await db.collection('purchase_records').add({
      data: {
        _openid: openid,
        out_trade_no: outTradeNo,
        product_id: productId,
        product_name: productName,
        amount: amount,
        status: 'pending', // pending / paid / failed
        pay_method: 'virtual_pay',
        created_at: db.serverDate(),
        paid_at: null,
        transaction_id: ''
      }
    })
    orderId = orderRes._id
  } catch (e) {
    console.error('[createVirtualPaymentOrder] 创建订单失败:', e)
    return { success: false, message: '创建订单失败，请重试' }
  }

  // 2. 构造虚拟支付签名参数
  // buyQuantity：购买数量（虚拟支付以「金币」为单位，1 分 = 1 金币，最小 1）
  var buyQuantity = amount

  var signDataObj = {
    offerId: OFFER_ID,
    buyQuantity: buyQuantity,
    env: PAY_ENV,
    outTradeNo: outTradeNo,
    currencyType: 'CNY',
    productId: productId
  }

  var signDataStr = JSON.stringify(signDataObj)

  // 3. 计算签名：HMAC-SHA256(signData, APP_KEY) → Base64
  var signature = crypto
    .createHmac('sha256', APP_KEY)
    .update(signDataStr)
    .digest('base64')

  return {
    success: true,
    orderId: orderId,
    outTradeNo: outTradeNo,
    paymentParams: {
      signData: signDataStr,
      signature: signature,
      mode: 'normal_goods'
    }
  }
}
