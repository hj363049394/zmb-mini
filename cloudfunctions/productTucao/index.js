const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { action } = event
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    switch (action) {
      case 'checkAdmin': {
        let adminOpenids = []
        try {
          const configRes = await db.collection('config').doc('admin_config').get()
          adminOpenids = configRes.data.adminOpenids || []
        } catch (e) {
          // config集合或admin_config记录不存在
          return { code: 0, isAdmin: false, openid: openid, error: 'config_not_found: ' + e.message }
        }
        return { code: 0, isAdmin: adminOpenids.indexOf(openid) !== -1, openid: openid, adminOpenids: adminOpenids }
      }

      case 'getAnnouncement': {
        const annRes = await db.collection('announcements')
          .limit(1)
          .orderBy('updatedAt', 'desc')
          .get()
        return { code: 0, data: annRes.data[0] || null }
      }

      case 'submitOfficialReply': {
        const { postId, replyData } = event
        // 验证管理员权限
        const configRes = await db.collection('config').doc('admin_config').get()
        const adminOpenids = configRes.data.adminOpenids || []
        if (adminOpenids.indexOf(openid) === -1) {
          return { code: -1, msg: '无管理员权限' }
        }

        await db.collection('product_tucao').doc(postId).update({
          data: {
            status: 'replied',
            officialReply: _.set(replyData)
          }
        })
        return { code: 0, msg: '回音已提交' }
      }

      case 'markShipped': {
        const { postId, shippedVersion } = event
        // 验证管理员权限
        const configRes2 = await db.collection('config').doc('admin_config').get()
        const adminOpenids2 = configRes2.data.adminOpenids || []
        if (adminOpenids2.indexOf(openid) === -1) {
          return { code: -1, msg: '无管理员权限' }
        }

        const postRes = await db.collection('product_tucao').doc(postId).get()
        const officialReply = postRes.data.officialReply || {}
        officialReply.shippedVersion = shippedVersion

        await db.collection('product_tucao').doc(postId).update({
          data: {
            status: 'shipped',
            officialReply: _.set(officialReply)
          }
        })
        return { code: 0, msg: '已标记上线' }
      }

      default:
        return { code: -1, msg: '未知操作' }
    }
  } catch (err) {
    console.error('productTucao 云函数错误:', err)
    return { code: -1, msg: '操作失败: ' + err.message, error: err }
  }
}
