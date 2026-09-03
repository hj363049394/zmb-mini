const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

var db = cloud.database()
var _ = db.command

var OSS_BASE = 'https://bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/'

// productId → OSS 文件 URL 映射
var PRODUCT_FILE_MAP = {
  'knowledge_cat_1':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-01_%E5%B7%A5%E7%A7%8D%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf',
  'knowledge_cat_2':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-02_%E8%A3%85%E4%BF%AE%E6%A0%87%E5%87%86%E8%A7%84%E8%8C%83%E5%BA%93.pdf',
  'knowledge_cat_3':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-03_%E8%A3%85%E4%BF%AE%E5%89%8D%E6%9C%9F%E8%A7%84%E5%88%92.pdf',
  'knowledge_cat_4':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-04_%E8%A3%85%E4%BF%AE%E5%90%88%E5%90%8C%E4%B8%8E%E6%B3%95%E5%BE%8B%E4%BF%9D%E9%9A%9C.pdf',
  'knowledge_cat_5':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-05_%E8%A3%85%E4%BF%AE%E9%A2%84%E7%AE%97%E4%B8%8E%E6%88%90%E6%9C%AC%E6%8E%A7%E5%88%B6.pdf',
  'knowledge_cat_6':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-06_%E8%A3%85%E4%BF%AE%E6%9D%90%E6%96%99%E9%80%89%E8%B4%AD%E6%8C%87%E5%8D%97.pdf',
  'knowledge_cat_7':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-07_%E8%A3%85%E4%BF%AE%E5%B7%A5%E6%9C%9F%E4%B8%8E%E6%B5%81%E7%A8%8B%E7%AE%A1%E7%90%86.pdf',
  'knowledge_cat_8':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-08_%E5%AE%A4%E5%86%85%E8%AE%BE%E8%AE%A1%E4%B8%8E%E7%A9%BA%E9%97%B4%E8%A7%84%E5%88%92.pdf',
  'knowledge_cat_9':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-09_%E8%A3%85%E4%BF%AE%E9%A3%8E%E6%A0%BC%E4%B8%8E%E8%BD%AF%E8%A3%85%E6%90%AD%E9%85%8D.pdf',
  'knowledge_cat_10': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-10_%E5%AE%A4%E5%86%85%E7%8E%AF%E5%A2%83%E4%B8%8E%E5%81%A5%E5%BA%B7.pdf',
  'knowledge_cat_11': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-11_%E8%80%81%E6%88%BF%E7%BF%BB%E6%96%B0%E4%B8%8E%E5%B1%80%E9%83%A8%E6%94%B9%E9%80%A0.pdf',
  'knowledge_cat_12': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-12_%E6%99%BA%E8%83%BD%E5%AE%B6%E5%B1%85%E4%B8%8E%E8%AE%BE%E5%A4%87%E9%80%89%E8%B4%AD.pdf',
  'knowledge_cat_13': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-13_%E5%8E%BB%E5%AE%B6%E5%8A%A1%E5%8C%96%E5%85%8D%E6%89%93%E7%90%86%E8%A3%85%E4%BF%AE.pdf',
  'knowledge_cat_14': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-14_%E8%A3%85%E4%BF%AE%E7%BF%BB%E8%BD%A6%E9%81%BF%E5%9D%91.pdf',
  'knowledge_cat_15': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-15_%E8%A3%85%E4%BF%AE%E5%89%8D%E5%BF%85%E4%B9%B0%E7%89%A9%E5%93%81%E6%B8%85%E5%8D%95.pdf',
  'knowledge_cat_16': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-16_%E4%B8%8D%E5%90%8C%E5%AE%B6%E5%BA%AD%E7%BB%93%E6%9E%84%E8%A3%85%E4%BF%AE%E5%B7%AE%E5%BC%82%E5%8C%96%E6%96%B9%E6%A1%88.pdf',
  'knowledge_cat_17': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-17_%E6%96%BD%E5%B7%A5%E6%B5%81%E7%A8%8B%E4%B8%8E%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf',
  'knowledge_cat_18': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-18_%E8%BD%AF%E8%A3%85%E9%87%87%E8%B4%AD%E6%B8%85%E5%8D%95.pdf',
  // 全知识库合集（18 大类合并 PDF，付费/广告解锁后下载）
  'knowledge_all':    OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-%E5%85%A8%E7%9F%A5%E8%AF%86%E5%BA%93%E5%90%88%E9%9B%86.pdf',
  // 全工种验收合集（24 工种 139 项，复用工种验收标准 PDF，待单独生成）
  'knowledge_trade_all': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%99%BD%E7%9F%A5%E8%AF%86%E5%BA%93-01_%E5%B7%A5%E7%A7%8D%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf'
}

// 商品定价与解锁方式配置（amount 单位：分）
// 与 miniprogram/data/knowledgeProducts.js 保持同步
var PRODUCT_PRICE_MAP = {
  'knowledge_cat_1':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_trade_all':  { amount: 990,  unlock: 'paid_only', label: '9.9 元' },
  'knowledge_cat_2':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_3':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_4':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_5':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_6':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_7':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_8':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_9':      { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_10':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_11':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_12':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_13':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_14':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_15':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_16':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_17':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_cat_18':     { amount: 490,  unlock: 'paid_only', label: '4.9 元' },
  'knowledge_all':        { amount: 1990, unlock: 'paid_only', label: '19.9 元' }
}

exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var openid = wxContext.OPENID

  var productId = event.productId
  if (!productId) {
    return { success: false, message: '缺少 productId' }
  }

  var fileUrl = PRODUCT_FILE_MAP[productId]
  if (!fileUrl) {
    return { success: false, message: '该资料暂未上传，请稍后再试' }
  }

  var priceConfig = PRODUCT_PRICE_MAP[productId] || { amount: 0, unlock: 'free', label: '免费' }
  var unlockType = event.unlockType || 'free'

  // ===== 模拟支付模式（仅开发/测试环境使用）=====
  // 配置开关见 config/download.js → MOCK_PAYMENT_ENABLED
  if (unlockType === 'mock') {
    return {
      success: true,
      url: fileUrl,
      productId: productId,
      expiredAt: Date.now() + 7200000,
      price: priceConfig,
      mockMode: true,
      message: '模拟支付模式，已跳过支付校验'
    }
  }

  // ===== 校验解锁资格 =====
  // 所有商品统一为 paid_only（激励广告已移除）
  // 保留 ad 解锁路径兼容历史已解锁用户

  if (unlockType === 'paid') {
    var paidOk = await checkPaidRecord(openid, productId, event.transactionId)
    if (!paidOk) {
      return {
        success: false,
        message: '支付校验失败，请重试',
        needPaid: true,
        amount: priceConfig.amount,
        label: priceConfig.label
      }
    }
  } else if (unlockType === 'ad') {
    // 兼容：历史通过广告解锁的用户，仍可下载
    var adOk = await checkAdRecord(openid, productId, event.adToken)
    if (!adOk) {
      return {
        success: false,
        message: '广告解锁校验失败，请付费解锁',
        needPaid: true,
        amount: priceConfig.amount,
        label: priceConfig.label
      }
    }
  } else {
    return {
      success: false,
      message: '该资料需要付费解锁后才能下载',
      needPaid: true,
      amount: priceConfig.amount,
      label: priceConfig.label
    }
  }

  return {
    success: true,
    url: fileUrl,
    productId: productId,
    expiredAt: Date.now() + 7200000,
    price: priceConfig
  }
}

// 合集覆盖关系：购买合集后，合集覆盖的所有单篇自动解锁
function getUnlockableIds(productId) {
  if (productId === 'knowledge_all') return ['knowledge_all']
  if (productId === 'knowledge_trade_all') return ['knowledge_trade_all']
  if (productId === 'knowledge_cat_1') {
    return ['knowledge_cat_1', 'knowledge_trade_all', 'knowledge_all']
  }
  if (productId.indexOf('knowledge_cat_') === 0) {
    return [productId, 'knowledge_all']
  }
  return [productId]
}

// 校验付费记录：
//   - 有 transactionId（微信支付交易号，全局唯一）：按 openid+凭证直查（单篇/合集凭证均可解锁）
//   - 无凭证：按 openid + 商品集合（含合集覆盖）查库
async function checkPaidRecord(openid, productId, transactionId) {
  try {
    var query = {}
    if (transactionId) {
      query = { status: 'paid', transaction_id: transactionId }
      if (openid) query._openid = openid
    } else {
      query = {
        status: 'paid',
        product_id: _.in(getUnlockableIds(productId))
      }
      if (openid) query._openid = openid
    }

    var res = await db.collection('purchase_records').where(query).limit(1).get()
    return res.data && res.data.length > 0
  } catch (e) {
    console.warn('[createDownloadUrl] 校验付费记录异常:', e)
    return false
  }
}

// 校验广告解锁记录：优先按 adToken 校验，未传则按 openid+productId 查库
async function checkAdRecord(openid, productId, adToken) {
  try {
    var db = cloud.database()
    var query = {
      product_id: productId,
      status: 'completed'
    }
    if (openid) query._openid = openid
    if (adToken) query.ad_token = adToken

    var res = await db.collection('ad_unlock_records').where(query).limit(1).get()
    return res.data && res.data.length > 0
  } catch (e) {
    console.warn('[createDownloadUrl] 校验广告解锁异常:', e)
    return false
  }
}

// 保留旧函数名兼容（已废弃，内部改用 checkPaidRecord/checkAdRecord）
async function verifyPurchase(productId, transactionId) {
  return checkPaidRecord(null, productId, transactionId)
}

async function verifyAdUnlock(productId, adToken) {
  return checkAdRecord(null, productId, adToken)
}
