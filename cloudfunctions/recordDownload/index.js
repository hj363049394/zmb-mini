const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var OPENID = wxContext.OPENID
  var productId = event.productId
  var productName = event.productName

  if (!productId) {
    return { success: false, message: '缺少 productId' }
  }

  try {
    var db = cloud.database()
    await db.collection('download_records').add({
      data: {
        _openid: OPENID,
        product_id: productId,
        product_name: productName || '',
        download_time: Date.now()
      }
    })
    return { success: true }
  } catch (err) {
    return { success: false, message: '记录失败: ' + err.message }
  }
}
