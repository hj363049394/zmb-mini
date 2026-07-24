const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  var wxContext = cloud.getWXContext()
  var OPENID = wxContext.OPENID

  try {
    var db = cloud.database()
    var result = await db.collection('download_records')
      .where({ _openid: OPENID })
      .orderBy('download_time', 'desc')
      .limit(100)
      .get()

    return { success: true, list: result.data }
  } catch (err) {
    return { success: true, list: [] }
  }
}
