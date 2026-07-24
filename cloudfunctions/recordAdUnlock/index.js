const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()
var _ = db.command

// 每用户每日最多观看激励视频次数
var DAILY_AD_LIMIT = 5

/**
 * 记录广告解锁 + 频率限制校验
 * 客户端在激励视频 onClose(isEnded=true) 后调用
 * 入参：{ productId, productName }
 * 出参：{ success, adToken, adCountToday, message }
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  if (!openid) {
    return { success: false, message: '用户未登录' }
  }

  var productId = event.productId
  if (!productId) {
    return { success: false, message: '缺少 productId' }
  }

  // 1. 检查该商品是否已解锁过（永久有效，无需重复观看）
  try {
    var existRes = await db.collection('ad_unlock_records').where({
      _openid: openid,
      product_id: productId,
      status: 'completed'
    }).limit(1).get()

    if (existRes.data && existRes.data.length > 0) {
      // 已解锁过，直接返回原 token，不消耗今日次数
      return {
        success: true,
        adToken: existRes.data[0].ad_token,
        adCountToday: await getTodayAdCount(openid),
        message: '该资料已通过广告解锁，无需重复观看'
      }
    }
  } catch (e) {
    console.warn('[recordAdUnlock] 查询已解锁记录异常:', e)
  }

  // 2. 校验今日广告观看次数
  var todayCount = await getTodayAdCount(openid)
  if (todayCount >= DAILY_AD_LIMIT) {
    return {
      success: false,
      message: '今日广告次数已用完，可付费解锁或明日再看',
      adCountToday: todayCount,
      dailyLimit: DAILY_AD_LIMIT
    }
  }

  // 3. 写入广告解锁记录
  var adToken = 'ad_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8)
  var now = new Date()
  var todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')

  try {
    await db.collection('ad_unlock_records').add({
      data: {
        _openid: openid,
        product_id: productId,
        product_name: event.productName || '',
        ad_token: adToken,
        status: 'completed',
        ad_date: todayStr,
        created_at: db.serverDate()
      }
    })

    return {
      success: true,
      adToken: adToken,
      adCountToday: todayCount + 1,
      dailyLimit: DAILY_AD_LIMIT,
      message: '广告解锁成功'
    }
  } catch (e) {
    console.error('[recordAdUnlock] 写入记录失败:', e)
    return { success: false, message: '记录广告解锁失败，请重试' }
  }
}

// 获取用户今日广告观看次数
async function getTodayAdCount(openid) {
  var now = new Date()
  var todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')

  try {
    var res = await db.collection('ad_unlock_records').where({
      _openid: openid,
      ad_date: todayStr,
      status: 'completed'
    }).count()
    return res.total || 0
  } catch (e) {
    console.warn('[recordAdUnlock] 查询今日次数异常:', e)
    return 0
  }
}
