const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const axios = require('axios')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

// ===== 微信支付V3配置（私有仓库，直接写入代码）=====
// 参数在微信支付商户平台 pay.weixin.qq.com 获取：
//   账户中心 → 商户信息 → 商户号
//   账户中心 → API安全 → API证书（下载 apiclient_key.pem + 查看证书序列号）
//   账户中心 → API安全 → APIv3密钥（自行设置，32位）
var MCH_ID = '1117205131'
var SERIAL_NO = '184F72D5B8BC7E2D76B9ED22D7859172FEE8FAD1'
var API_V3_KEY = 'HaoJianDuQiuYue73202013062012345'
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
var NOTIFY_URL = '' // 不设回调地址，靠客户端主动查询订单状态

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
