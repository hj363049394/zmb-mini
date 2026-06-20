// 云函数：getTucaoReplyCount
// 获取多个帖子的回应数量

const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { postIds } = event

  if (!postIds || !Array.isArray(postIds) || postIds.length === 0) {
    return {
      code: 0,
      data: {}
    }
  }

  try {
    // 批量查询所有回应
    const replyResult = await db.collection('tucao_replies')
      .where({
        postId: _.in(postIds),
        status: 'normal'
      })
      .field({
        postId: true
      })
      .limit(1000)
      .get()

    const replies = replyResult.data || []

    // 统计每个帖子的回应数量
    const replyCountMap = {}
    replies.forEach(reply => {
      replyCountMap[reply.postId] = (replyCountMap[reply.postId] || 0) + 1
    })

    return {
      code: 0,
      data: replyCountMap
    }
  } catch (err) {
    console.error('getTucaoReplyCount 云函数错误:', err)
    return {
      code: -1,
      msg: '获取回应数量失败',
      error: err
    }
  }
}
