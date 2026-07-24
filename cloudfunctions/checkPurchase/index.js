const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

/**
 * 检查用户是否已购买/已通过广告解锁某商品
 * 入参：{ productId }
 * 出参：{ success, purchased: bool, unlockType: 'paid'|'ad'|null, record: {} }
 *
 * 用于下载面板打开时判断：
 *   - 已购买 → 直接显示「下载」按钮，无需再次付费
 *   - 已广告解锁 → 直接显示「下载」按钮，无需再次看广告
 *   - 未解锁 → 显示付费/广告双选项
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  if (!openid) {
    return { success: false, message: '用户未登录', purchased: false }
  }

  var productId = event.productId
  if (!productId) {
    return { success: false, message: '缺少 productId', purchased: false }
  }

  // 1. 检查付费记录
  try {
    var paidRes = await db.collection('purchase_records').where({
      _openid: openid,
      product_id: productId,
      status: 'paid'
    }).limit(1).get()

    if (paidRes.data && paidRes.data.length > 0) {
      return {
        success: true,
        purchased: true,
        unlockType: 'paid',
        record: {
          orderId: paidRes.data[0]._id,
          transactionId: paidRes.data[0].transaction_id,
          paidAt: paidRes.data[0].paid_at
        }
      }
    }
  } catch (e) {
    console.warn('[checkPurchase] 查询付费记录异常:', e)
  }

  // 2. 检查广告解锁记录
  try {
    var adRes = await db.collection('ad_unlock_records').where({
      _openid: openid,
      product_id: productId,
      status: 'completed'
    }).limit(1).get()

    if (adRes.data && adRes.data.length > 0) {
      return {
        success: true,
        purchased: true,
        unlockType: 'ad',
        record: {
          adToken: adRes.data[0].ad_token,
          unlockedAt: adRes.data[0].created_at
        }
      }
    }
  } catch (e) {
    console.warn('[checkPurchase] 查询广告解锁记录异常:', e)
  }

  return {
    success: true,
    purchased: false,
    unlockType: null,
    record: null
  }
}
