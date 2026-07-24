const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()

/**
 * 获取用户已下载/已购买的资料列表
 * 合并查询三张表：
 *   1. purchase_records（付费购买，永久）
 *   2. ad_unlock_records（广告解锁，永久）
 *   3. download_records（下载行为记录，可能重复）
 *
 * 返回去重后的列表，按时间倒序排列
 */
exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var OPENID = wxContext.OPENID

  if (!OPENID) {
    return { success: false, list: [], message: '用户未登录' }
  }

  var mergedMap = {}

  // 1. 查询付费记录
  try {
    var paidRes = await db.collection('purchase_records')
      .where({ _openid: OPENID, status: 'paid' })
      .orderBy('paid_at', 'desc')
      .limit(100)
      .get()

    if (paidRes.data) {
      paidRes.data.forEach(function (it) {
        var pid = it.product_id
        if (!pid) return
        if (!mergedMap[pid]) {
          mergedMap[pid] = {
            productId: pid,
            productName: it.product_name || '',
            unlockType: 'paid',
            unlockTime: it.paid_at ? new Date(it.paid_at).getTime() : (it.created_at ? new Date(it.created_at).getTime() : Date.now()),
            transactionId: it.transaction_id || '',
            downloadCount: 0
          }
        }
      })
    }
  } catch (e) {
    console.warn('[getMyDownloads] 查询付费记录异常:', e)
  }

  // 2. 查询广告解锁记录
  try {
    var adRes = await db.collection('ad_unlock_records')
      .where({ _openid: OPENID, status: 'completed' })
      .orderBy('created_at', 'desc')
      .limit(100)
      .get()

    if (adRes.data) {
      adRes.data.forEach(function (it) {
        var pid = it.product_id
        if (!pid) return
        if (!mergedMap[pid]) {
          var ts = it.created_at
          if (ts && typeof ts === 'object') ts = new Date(ts).getTime()
          if (!ts) ts = Date.now()
          mergedMap[pid] = {
            productId: pid,
            productName: it.product_name || '',
            unlockType: 'ad',
            unlockTime: ts,
            adToken: it.ad_token || '',
            downloadCount: 0
          }
        }
      })
    }
  } catch (e) {
    console.warn('[getMyDownloads] 查询广告解锁记录异常:', e)
  }

  // 3. 查询下载记录（补充下载次数和最近下载时间）
  try {
    var dlRes = await db.collection('download_records')
      .where({ _openid: OPENID })
      .orderBy('download_time', 'desc')
      .limit(200)
      .get()

    if (dlRes.data) {
      dlRes.data.forEach(function (it) {
        var pid = it.product_id
        if (!pid) return
        if (!mergedMap[pid]) {
          // 旧版免费下载记录（无付费/广告解锁）
          mergedMap[pid] = {
            productId: pid,
            productName: it.product_name || '',
            unlockType: 'free',
            unlockTime: it.download_time || Date.now(),
            downloadCount: 1
          }
        } else {
          mergedMap[pid].downloadCount = (mergedMap[pid].downloadCount || 0) + 1
          // 更新最近下载时间
          var dlTime = it.download_time || 0
          if (dlTime > (mergedMap[pid].lastDownloadTime || 0)) {
            mergedMap[pid].lastDownloadTime = dlTime
          }
        }
      })
    }
  } catch (e) {
    console.warn('[getMyDownloads] 查询下载记录异常:', e)
  }

  // 4. 转换为数组并排序（按解锁时间或最近下载时间倒序）
  var list = Object.keys(mergedMap).map(function (key) {
    return mergedMap[key]
  }).sort(function (a, b) {
    var timeA = a.lastDownloadTime || a.unlockTime || 0
    var timeB = b.lastDownloadTime || b.unlockTime || 0
    return timeB - timeA
  })

  return { success: true, list: list }
}
