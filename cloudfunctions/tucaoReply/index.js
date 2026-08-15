// 云函数：tucaoReply
// 处理吐槽回应相关操作，使用管理员权限更新数据库

const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { action, postId, replyData } = event
  const wxContext = cloud.getWXContext()

  try {
    switch (action) {
      case 'addReply': {
        // 内容安全检测：文字（防绕过前端直调云函数入库）
        if (replyData.content && replyData.content.trim()) {
          var checkRes = await cloud.callFunction({
            name: 'contentCheck',
            data: {
              action: 'checkText',
              content: replyData.content,
              scene: 2,
              openid: wxContext.OPENID
            }
          }).then(function (r) { return r.result; }).catch(function () {
            return { code: 0, msg: '检测服务异常，已放行' };
          });
          if (checkRes && checkRes.code === 1) {
            return { code: -1, msg: '回应内容包含违规信息，请修改后重试' };
          }
        }
        // 添加回应并更新帖子的回复数
        const replyResult = await db.collection('tucao_replies').add({
          data: {
            postId: replyData.postId,
            content: replyData.content,
            usefulCount: 0,
            authorNickname: replyData.authorNickname,
            authorAvatar: replyData.authorAvatar,
            status: 'normal',
            createTime: Date.now(),
            _openid: wxContext.OPENID
          }
        })

        // 更新帖子的回复数（使用管理员权限）
        await db.collection('tucao_posts').doc(replyData.postId).update({
          data: {
            replyCount: _.inc(1)
          }
        })

        return {
          code: 0,
          msg: '回应成功',
          data: replyResult
        }
      }

      case 'updateReplyCount':
        // 使用管理员权限更新帖子的回复数
        if (!postId) {
          return { code: -1, msg: '缺少 postId' }
        }
        const updateResult = await db.collection('tucao_posts').doc(postId).update({
          data: {
            replyCount: _.inc(1)
          }
        })
        return {
          code: 0,
          msg: '更新成功',
          data: updateResult
        }

      case 'getReplyCount':
        // 获取帖子的回应数量
        const countResult = await db.collection('tucao_replies')
          .where({
            postId: postId,
            status: 'normal'
          })
          .count()

        return {
          code: 0,
          data: {
            count: countResult.total
          }
        }

      default:
        return {
          code: -1,
          msg: '未知操作'
        }
    }
  } catch (err) {
    console.error('tucaoReply 云函数错误:', err)
    return {
      code: -1,
      msg: '操作失败: ' + err.message,
      error: err
    }
  }
}
