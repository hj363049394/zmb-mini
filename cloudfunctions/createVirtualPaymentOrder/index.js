const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const axios = require('axios')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

// ===== 微信支付V3配置（从云开发环境变量读取，避免密钥泄露到代码仓库）=====
// 在云开发控制台 → 云函数 → 环境变量 中设置：
//   WXPAY_MCH_ID      = 商户号（10位数字，如 1234567890）
//   WXPAY_SERIAL_NO   = 商户证书序列号（如 1234567890ABCDEF...）
//   WXPAY_PRIVATE_KEY  = 商户API证书私钥（apiclient_key.pem 的完整PEM内容）
//   WXPAY_API_V3_KEY   = APIv3密钥（32位字符串，用于回调解密）
//   WXPAY_NOTIFY_URL   = 支付回调地址（可选，不设则靠客户端主动查询订单状态）
//
// 以上参数在微信支付商户平台 pay.weixin.qq.com 获取：
//   账户中心 → 商户信息 → 商户号
//   账户中心 → API安全 → API证书（下载 apiclient_key.pem + 查看证书序列号）
//   账户中心 → API安全 → APIv3密钥（自行设置，32位）
var MCH_ID = process.env.WXPAY_MCH_ID || ''
var SERIAL_NO = process.env.WXPAY_SERIAL_NO || ''
var PRIVATE_KEY = process.env.WXPAY_PRIVATE_KEY || ''
var API_V3_KEY = process.env.WXPAY_API_V3_KEY || ''
var NOTIFY_URL = process.env.WXPAY_NOTIFY_URL || ''

// 生成微信支付V3 Authorization 头
// 签名串格式：HTTP_METHOD\n请求URL(不含域名)\n时间戳\n随机串\n请求体(GET为空)\n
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

// 生成前端 wx.requestPayment 所需的 paySign
// 签名串格式：小程序appid\n时间戳\n随机字符串\nprepay_id=xxx\n
function buildPaySign(appId, timeStamp, nonceStr, package) {
  var message = appId + '\n' + timeStamp + '\n' + nonceStr + '\n' + package + '\n'
  var sign = crypto.createSign('RSA-SHA256')
  sign.update(message)
  return sign.sign(PRIVATE_KEY, 'base64')
}

/**
 * 创建微信支付订单（JSAPI支付）
 * 入参：{ productId, productName, amount }
 *   amount 单位：分（元 * 100）
 * 出参：{ success, orderId, outTradeNo, paymentParams: { timeStamp, nonceStr, package, signType, paySign } }
 *
 * 流程：
 *   1. 写入订单记录（pending 状态）
 *   2. 调用微信支付V3统一下单API → 获取 prepay_id
 *   3. 生成 wx.requestPayment 所需参数（timeStamp/nonceStr/package/paySign）
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID
  var appId = wxContext.APPID

  if (!openid) {
    return { success: false, message: '用户未登录' }
  }

  var productId = event.productId
  var productName = event.productName || '知识库资料'
  var amount = event.amount // 单位：分

  if (!productId) {
    return { success: false, message: '缺少 productId' }
  }
  if (!amount || amount <= 0) {
    return { success: false, message: '金额异常' }
  }

  // 检查支付配置是否完成
  if (!MCH_ID || !PRIVATE_KEY || !SERIAL_NO) {
    return { success: false, message: '支付配置未完成，请在云开发控制台设置 WXPAY_MCH_ID / WXPAY_PRIVATE_KEY / WXPAY_SERIAL_NO 环境变量' }
  }

  // 1. 生成商户订单号
  var outTradeNo = 'KB' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase()

  // 2. 写入订单记录（待支付状态）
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
        pay_method: 'wxpay_jsapi',
        created_at: db.serverDate(),
        paid_at: null,
        transaction_id: ''
      }
    })
    orderId = orderRes._id
  } catch (e) {
    console.error('[createPaymentOrder] 创建订单失败:', e)
    return { success: false, message: '创建订单失败，请重试' }
  }

  // 3. 调用微信支付V3统一下单API
  var apiUrl = '/v3/pay/transactions/jsapi'
  var requestBody = {
    appid: appId,
    mchid: MCH_ID,
    description: productName,
    out_trade_no: outTradeNo,
    notify_url: NOTIFY_URL || 'https://api.mch.weixin.qq.com/v3/pay/notify', // 占位，靠客户端主动查询
    amount: {
      total: amount,
      currency: 'CNY'
    },
    payer: {
      openid: openid
    }
  }

  try {
    var auth = buildAuthorization('POST', apiUrl, requestBody)
    var res = await axios.post('https://api.mch.weixin.qq.com' + apiUrl, requestBody, {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': auth
      }
    })

    var prepayId = res.data.prepay_id
    if (!prepayId) {
      console.error('[createPaymentOrder] 统一下单未返回 prepay_id:', res.data)
      return { success: false, message: '统一下单失败，请重试', orderId: orderId }
    }

    // 4. 生成前端 wx.requestPayment 参数
    var timeStamp = Math.floor(Date.now() / 1000).toString()
    var nonceStr = crypto.randomBytes(16).toString('hex')
    var packageStr = 'prepay_id=' + prepayId
    var paySign = buildPaySign(appId, timeStamp, nonceStr, packageStr)

    return {
      success: true,
      orderId: orderId,
      outTradeNo: outTradeNo,
      paymentParams: {
        timeStamp: timeStamp,
        nonceStr: nonceStr,
        package: packageStr,
        signType: 'RSA',
        paySign: paySign
      }
    }
  } catch (e) {
    console.error('[createPaymentOrder] 统一下单失败:', e.response ? e.response.data : e.message)
    return {
      success: false,
      message: '统一下单失败：' + (e.response && e.response.data && e.response.data.message ? e.response.data.message : '请重试'),
      orderId: orderId
    }
  }
}
