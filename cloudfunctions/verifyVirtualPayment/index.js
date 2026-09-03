const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const axios = require('axios')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

// ===== 微信支付V3配置（私有仓库，直接写入代码，与 createVirtualPaymentOrder 保持一致）=====
var MCH_ID = '1117205131'
var SERIAL_NO = '184F72D5B8BC7E2D76B9ED22D7859172FEE8FAD1'
var PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\n' +
  'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDGlvRohbx1iyoO\n' +
  'fnpK+jax5rnnDhvrKpsUva6kG5tNsCvyRGKpf2f3fASh9Q6zSQTqS0gte/T0Eb68\n' +
  'ypOfaANc3Necww8CLrqhKwtdCLeG9BPEKp+Ul6BBnnnP87VH4SVwrciUVeJUt3n4\n' +
  'xxuVm1nB2w9p/Yk1rPar5cdm8IvOJW0RTZw8Sq/VrvJCUl8LNdyPVOwL6rs+zCDr\n' +
  've08c7rvJvBcMd0tRNqCvRD7Sdmtr0dObvDmqJkhUFkU5fu75M0XiWuiYHRTpmx3\n' +
  '8EnL4NSsBJhJ7HTCAuxhZQExJef5T6qG9kO4LdzD3t+eawHXNcJaUTAQL2lhs6W7\n' +
  '/mkcaL8JAgMBAAECggEAEda3h7gTsL9afMjRtXB6f0qJgn7a9Snzmk5bpLQyJC1i\n' +
  'FTYdYrpmHW4PgHjh5Cr3/Q/cIPHUlCQP7SeJUTVnr+zKlXNUIs8NxrJ2J9pDmiTM\n' +
  'rb9ibFeedqaErLBopVdNJK0HqoN4fEGq/DTufmbhDi/eV5gFvkOWOOTAH7gV5uN/\n' +
  'OJO5XvWcQNeI8jB4uZmxExwonVPp5qGO3p6AavtxXklJvTX8InWOfV8n7AbfZWsJ\n' +
  'FiIsQ72D2GECIy197Oz70VtPj2G9ZMlQ0fr2shD4NnzBWgW2bJQU+XcY4CjOOcUd\n' +
  's48TyJaGSe5ckyaQZfwTGYjwYcQAIkomHMpBUSlzbQKBgQDrDJh/+rLDR+kTL8Su\n' +
  'AJ9XUmGW2NPKerC5F10mgfYSA5C0chdWyQkXXqacKiGSZnx9rZkQDLLXS2zTz41R\n' +
  'pnRWfB7T2JGu1BPcqwIevwRI4dQLs4UsVf5S58jIECY1CwdtFni5A6iTTzMYLbGt\n' +
  '8aq1BJwnn/eS4wBp/nRC3PzFLwKBgQDYSmrW0sr3iTdVq3luVMzC3anPgOfsLSX+\n' +
  'iwuK9UodNnDKsxs0qaZkK+MWRXJnLxash222gAqPs397LJNdkwehbPfWggsYiHTK\n' +
  'iWgSkQdpJ8WrH8WVd0I89RAY+1qneBLGkFTeKy35HjF5tY5AyFf/C4Tav26tea/e\n' +
  'EzC8/o0hRwKBgDcf6xwIpaga01TGnS/ZwYTvMyf3jiQshgnCqvv++sDayTMolsSp\n' +
  'vVIXxqdVUi5NjuDCt+UFtWO8srcyNAh0K1ClJ22zmucPoeDc0lB3p/+Xxu0/mvn8\n' +
  '6Pp0lagl8W/7ODCjVoi9jOmPZ4JCJSuQQ+LUQ/MfFycByfUR0h5kSXvNAoGAWV8m\n' +
  'lm2zgGUqgDPCkVxo33xIVn2lV2mwcWVy95Azd66vHJK1gyU2o92ej+1SQGCstc2f\n' +
  '//EYbBh3bKYWnmvKk2E7Z1+ExjZcS/RLFKDotwLAIt2V/xSwQg/g/vGdm+V5nKK2\n' +
  '7rZY4L8hInFqvkoKUlCoLNs9GGFX0iOL2Aw2tLECgYEAz0qN7uE2CHQ0R2sr8MBD\n' +
  'NwAwW5NfnOu4SaswaXh8qMsVjxmz+Afq9nZ1HS8PObfeyb5PtuCAFVU8+fxT+Qiw\n' +
  'CgCL4u2A0pcMJK4wZxWlkR0iCFnPeNF+Y7o9vGRTNxODuIRrZPeEV6xewUL49VO/\n' +
  'Qlma3VqOUW4vYn2a1d8DNe0=\n' +
  '-----END PRIVATE KEY-----'

// 生成微信支付V3 Authorization 头（GET 请求 body 为空）
function buildAuthorization(method, urlPath, body) {
  var timestamp = Math.floor(Date.now() / 1000).toString()
  var nonce = crypto.randomBytes(16).toString('hex')
  var bodyStr = body ? JSON.stringify(body) : ''

  var message = method + '\n' + urlPath + '\n' + timestamp + '\n' + nonce + '\n' + bodyStr + '\n'

  var sign = crypto.createSign('RSA-SHA256')
  sign.update(message)
  var signature = sign.sign(PRIVATE_KEY, 'base64')

  return 'WECHATPAY2-SHA256-RSA2048 mchid="' + MCH_ID + '",nonce_str="' + nonce + '",timestamp="' + timestamp + '",serial_no="' + SERIAL_NO + '",signature="' + signature + '"'
}

/**
 * 支付状态验证（通过微信支付V3查询订单API）
 * 客户端 wx.requestPayment 成功后调用
 * 入参：{ productId, orderId }
 *   orderId：商户订单记录 ID（createVirtualPaymentOrder 返回）
 * 出参：{ success, message, transactionId }
 *
 * 验证逻辑：
 *   1. 查询订单记录，确认存在且属于当前用户
 *   2. 幂等检查：已支付直接返回成功
 *   3. 调用微信支付V3查询订单API，确认 trade_state === SUCCESS
 *   4. 更新订单状态为 paid，写入 transaction_id
 *   5. 返回成功，客户端据此调 createDownloadUrl 获取下载链接
 *
 * 注：不依赖客户端传来的 transactionId，直接向微信支付服务器查询真实状态，更安全。
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  if (!openid) {
    return { success: false, message: '用户未登录' }
  }

  var productId = event.productId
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

  // 2. 越权检查：只能查询自己的订单
  if (order._openid !== openid) {
    return { success: false, message: '无权操作此订单' }
  }

  // 3. 幂等检查：已支付直接返回成功
  if (order.status === 'paid') {
    return { success: true, message: '订单已支付', transactionId: order.transaction_id }
  }

  // 4. 调用微信支付V3查询订单API
  //    GET /v3/pay/transactions/out-trade-no/{out_trade_no}?mchid={mchid}
  var outTradeNo = order.out_trade_no
  var apiUrl = '/v3/pay/transactions/out-trade-no/' + outTradeNo + '?mchid=' + MCH_ID

  try {
    var auth = buildAuthorization('GET', apiUrl, null)
    var res = await axios.get('https://api.mch.weixin.qq.com' + apiUrl, {
      headers: {
        'Accept': 'application/json',
        'Authorization': auth
      }
    })

    var tradeState = res.data.trade_state
    var transactionId = res.data.transaction_id || ''

    // 5. 支付成功则更新订单状态
    if (tradeState === 'SUCCESS') {
      await db.collection('purchase_records').doc(orderId).update({
        data: {
          status: 'paid',
          transaction_id: transactionId,
          paid_at: db.serverDate(),
          verify_time: Date.now()
        }
      })
      return {
        success: true,
        message: '支付校验成功',
        transactionId: transactionId,
        productId: order.product_id
      }
    } else {
      // 未支付（NOTPAY / USERPAYING / CLOSED 等）
      return {
        success: false,
        message: '支付未完成（' + tradeState + '）',
        tradeState: tradeState
      }
    }
  } catch (e) {
    console.error('[verifyPayment] 查询微信支付订单失败:', e.response ? e.response.data : e.message)
    return { success: false, message: '查询支付状态失败，请重试' }
  }
}
