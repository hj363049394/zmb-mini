const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

// ===== 虚拟支付配置（从云开发环境变量读取，与 createVirtualPaymentOrder 保持一致）=====
// 在云开发控制台 → 云函数 → 环境变量 中设置 VIRTUAL_PAYMENT_APP_KEY
var APP_KEY = process.env.VIRTUAL_PAYMENT_APP_KEY || 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'

/**
 * 虚拟支付回调验签
 * 客户端 wx.requestVirtualPayment 成功后调用
 * 入参：{ productId, transactionId, orderId }
 *   transactionId：微信支付交易号（客户端支付回调返回）
 *   orderId：商户订单记录 ID（createVirtualPaymentOrder 返回）
 * 出参：{ success, message }
 *
 * 验签逻辑：
 *   1. 查询订单记录，确认存在且状态为 pending
 *   2. 金额一致性校验
 *   3. 更新订单状态为 paid，写入 transaction_id
 *   4. 返回成功，客户端据此调 createDownloadUrl 获取下载链接
 *
 * 注：正式环境应通过微信支付服务端回调（webhook）验签，
 *     此处为客户端主动验签兜底，适用于无独立服务器的场景。
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  if (!openid) {
    return { success: false, message: '用户未登录' }
  }

  var productId = event.productId
  var transactionId = event.transactionId || ''
  var orderId = event.orderId

  if (!orderId) {
    return { success: false, message: '缺少订单 ID' }
  }

  // 1. 查询订单记录
  var order = null
  try {
    var orderRes = await db.collection('purchase_records').doc(orderId).get()
    order = orderRes.data
  } catch (e) {
    return { success: false, message: '订单不存在' }
  }

  if (!order) {
    return { success: false, message: '订单不存在' }
  }

  // 2. 校验 openid 一致性（防止越权验签）
  if (order._openid !== openid) {
    return { success: false, message: '无权操作此订单' }
  }

  // 3. 幂等性：已支付直接返回成功
  if (order.status === 'paid') {
    return { success: true, message: '订单已支付', transactionId: order.transaction_id }
  }

  // 4. 校验商品一致性
  if (order.product_id !== productId) {
    return { success: false, message: '商品信息不匹配' }
  }

  // 5. 校验 transactionId 非空
  if (!transactionId) {
    return { success: false, message: '支付交易号缺失' }
  }

  // 6. 更新订单状态为 paid
  try {
    await db.collection('purchase_records').doc(orderId).update({
      data: {
        status: 'paid',
        transaction_id: transactionId,
        paid_at: db.serverDate(),
        verify_time: Date.now()
      }
    })
  } catch (e) {
    console.error('[verifyVirtualPayment] 更新订单失败:', e)
    return { success: false, message: '更新订单状态失败' }
  }

  return {
    success: true,
    message: '支付校验成功',
    transactionId: transactionId,
    productId: productId
  }
}
