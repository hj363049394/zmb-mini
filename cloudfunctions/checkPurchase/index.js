const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()
var _ = db.command

/**
 * 合集覆盖关系：购买合集后，合集覆盖的所有单篇自动解锁
 * getUnlockableIds(productId) 返回"能解锁该商品"的商品集合（含自身）
 */
function getUnlockableIds(productId) {
  // 全知识库合集：仅自身
  if (productId === 'knowledge_all') return ['knowledge_all']
  // 全工种验收合集：仅自身
  if (productId === 'knowledge_trade_all') return ['knowledge_trade_all']
  // 工种验收标准：可被 全工种合集 / 全知识库合集 解锁
  if (productId === 'knowledge_cat_1') {
    return ['knowledge_cat_1', 'knowledge_trade_all', 'knowledge_all']
  }
  // 其他单篇分类：可被 全知识库合集 解锁
  if (productId.indexOf('knowledge_cat_') === 0) {
    return [productId, 'knowledge_all']
  }
  return [productId]
}

/**
 * 检查用户是否已购买某商品（含合集覆盖）
 * 入参：{ productId }
 * 出参：{ success, purchased: bool, unlockType: 'paid'|'ad'|null,
 *         coveredBy: 'knowledge_all'|'knowledge_trade_all'|null, record: {} }
 *
 * coveredBy：当商品是被合集解锁（而非单独购买）时，返回合集 productId，
 *            前端据此显示"合集已包含"并隐藏合集升级选项。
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

  // 1. 检查付费记录（含合集覆盖：一次查询所有可解锁该商品的商品）
  try {
    var unlockable = getUnlockableIds(productId)
    var paidRes = await db.collection('purchase_records').where({
      _openid: openid,
      status: 'paid',
      product_id: _.in(unlockable)
    }).limit(unlockable.length).get()

    if (paidRes.data && paidRes.data.length > 0) {
      // 优先取单篇购买记录；否则取合集购买记录
      var selfRecord = null
      var collectionRecord = null
      for (var i = 0; i < paidRes.data.length; i++) {
        var rec = paidRes.data[i]
        if (rec.product_id === productId) {
          selfRecord = rec
        } else if (!collectionRecord) {
          collectionRecord = rec
        }
      }
      var record = selfRecord || collectionRecord
      return {
        success: true,
        purchased: true,
        unlockType: 'paid',
        coveredBy: selfRecord ? null : collectionRecord.product_id,
        record: {
          orderId: record._id,
          productId: record.product_id,
          transactionId: record.transaction_id,
          paidAt: record.paid_at
        }
      }
    }
  } catch (e) {
    console.warn('[checkPurchase] 查询付费记录异常:', e)
  }

  // 2. 检查广告解锁记录（历史兼容，仅按单篇商品查询）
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
        coveredBy: null,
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
    coveredBy: null,
    record: null
  }
}
