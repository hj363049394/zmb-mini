const db = wx.cloud.database()

Page({
  data: {
    postId: '',
    post: null,
    replies: [],
    hasVoted: false,
    replyContent: '',
    loadingReplies: true
  },

  onLoad: function(options) {
    if (options.id) {
      this.setData({ postId: options.id })
      this.loadPost()
      this.loadReplies()
      this.checkVoted()
    }
  },

  loadPost: function() {
    var that = this
    db.collection('tucao_posts').doc(that.data.postId).get().then(res => {
      var post = res.data
      if (!post) {
        wx.showToast({ title: '帖子不存在', icon: 'none' })
        return
      }

      // 格式化
      var categoryMap = {
        material: '材料坑', construction: '施工坑', design: '设计坑',
        contract: '合同坑', aftercare: '售后坑', other: '其他'
      }
      var diff = Date.now() - post.createTime
      var timeAgo = diff < 3600000 ? Math.floor(diff / 3600000) + '小时前' :
                     diff < 86400000 ? Math.floor(diff / 86400000) + '天前' :
                     Math.floor(diff / 86400000) + '天前'
      post.categoryName = categoryMap[post.category] || '其他'
      post.timeAgo = timeAgo

      that.setData({ post: post })
      wx.setNavigationBarTitle({ title: post.categoryName + '吐槽' })
    }).catch(err => {
      console.error('加载帖子失败:', err)
      wx.showToast({ title: '加载失败', icon: 'none' })
    })
  },

  loadReplies: function() {
    var that = this
    db.collection('tucao_replies')
      .where({ postId: that.data.postId, status: 'normal' })
      .orderBy('createTime', 'asc')
      .get().then(res => {
        var replies = (res.data || []).map(function(item) {
          var d = Date.now() - item.createTime
          item.timeAgo = d < 3600000 ? Math.floor(d / 3600000) + '小时前' :
                         d < 86400000 ? Math.floor(d / 86400000) + '天前' :
                         Math.floor(d / 86400000) + '天前'
          item.hasVoted = false
          return item
        })
        that.setData({ replies: replies, loadingReplies: false })
      }).catch(err => {
        that.setData({ loadingReplies: false })
      })
  },

  checkVoted: function() {
    var that = this
    var openid = getApp().globalData.openid || wx.getStorageSync('openid') || ''
    if (!openid) return
    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: that.data.postId,
      targetType: 'post'
    }).count().then(res => {
      that.setData({ hasVoted: res.total > 0 })
    })
  },

  toggleUseful: function() {
    var that = this
    var openid = getApp().globalData.openid || wx.getStorageSync('openid') || ''

    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: that.data.postId,
      targetType: 'post'
    }).count().then(res => {
      if (res.total > 0) {
        db.collection('tucao_useful').where({
          _openid: openid,
          targetId: that.data.postId,
          targetType: 'post'
        }).remove().then(() => {
          db.collection('tucao_posts').doc(that.data.postId).update({
            data: { usefulCount: db.command.inc(-1) }
          })
          that.setData({ hasVoted: false })
          var post = that.data.post
          post.usefulCount = (post.usefulCount || 1) - 1
          that.setData({ post: post })
        })
      } else {
        db.collection('tucao_useful').add({
          data: { targetId: that.data.postId, targetType: 'post', createTime: Date.now() }
        }).then(() => {
          db.collection('tucao_posts').doc(that.data.postId).update({
            data: { usefulCount: db.command.inc(1) }
          })
          that.setData({ hasVoted: true })
          var post = that.data.post
          post.usefulCount = (post.usefulCount || 0) + 1
          that.setData({ post: post })
          wx.showToast({ title: '已标记有用', icon: 'none' })
        })
      }
    })
  },

  onReplyInput: function(e) {
    this.setData({ replyContent: e.detail.value })
  },

  submitReply: function() {
    var that = this
    var content = that.data.replyContent.trim()

    if (content.length < 5) {
      wx.showToast({ title: '回应至少5个字', icon: 'none' })
      return
    }

    // 检查是否设置了昵称
    var openid = getApp().globalData.openid || wx.getStorageSync('openid') || ''
    if (!openid) {
      wx.showToast({ title: '请先登录', icon: 'none' })
      return
    }

    db.collection('users').where({ _openid: openid }).count().then(res => {
      if (res.total === 0) {
        wx.showModal({
          title: '需要设置身份',
          content: '回应需要先设置昵称和头像',
          confirmText: '去设置',
          success: function(m) {
            if (m.confirm) {
              wx.navigateTo({ url: '/pages/profile/edit?from=tucao' })
            }
          }
        })
        return null
      }

      // 获取用户信息后提交
      return db.collection('users').where({ _openid: openid }).get()
    }).then(function(profileRes) {
      if (!profileRes || !profileRes.data || profileRes.data.length === 0) return

      var profile = profileRes.data[0]
      return db.collection('tucao_replies').add({
        data: {
          postId: that.data.postId,
          content: content,
          usefulCount: 0,
          authorNickname: profile.nickname || '匿名用户',
          authorAvatar: profile.avatarUrl || '',
          status: 'normal',
          createTime: Date.now()
        }
      })
    }).then(function() {
      // 更新回复数
      db.collection('tucao_posts').doc(that.data.postId).update({
        data: { replyCount: db.command.inc(1) }
      })

      that.setData({ replyContent: '' })
      wx.showToast({ title: '回应成功', icon: 'none' })

      // 刷新列表
      that.loadReplies()

      // 更新本地帖子回复数
      var post = that.data.post
      post.replyCount = (post.replyCount || 0) + 1
      that.setData({ post: post })
    }).catch(function(err) {
      console.error('回应失败:', err)
      wx.showToast({ title: '发送失败', icon: 'none' })
    })
  },

  toggleReplyUseful: function(e) {
    var that = this
    var replyId = e.currentTarget.dataset.id
    var openid = getApp().globalData.openid || wx.getStorageSync('openid') || ''

    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: replyId,
      targetType: 'reply'
    }).count().then(res => {
      if (res.total > 0) {
        db.collection('tucao_useful').where({
          _openid: openid, targetId: replyId, targetType: 'reply'
        }).remove().then(() => {
          db.collection('tucao_replies').doc(replyId).update({
            data: { usefulCount: db.command.inc(-1) }
          })
          var replies = that.data.replies
          for (var i = 0; i < replies.length; i++) {
            if (replies[i]._id === replyId) {
              replies[i].hasVoted = false
              replies[i].usefulCount = (replies[i].usefulCount || 1) - 1
              break
            }
          }
          that.setData({ replies: replies })
        })
      } else {
        db.collection('tucao_useful').add({
          data: { targetId: replyId, targetType: 'reply', createTime: Date.now() }
        }).then(() => {
          db.collection('tucao_replies').doc(replyId).update({
            data: { usefulCount: db.command.inc(1) }
          })
          var replies = that.data.replies
          for (var i = 0; i < replies.length; i++) {
            if (replies[i]._id === replyId) {
              replies[i].hasVoted = true
              replies[i].usefulCount = (replies[i].usefulCount || 0) + 1
              break
            }
          }
          that.setData({ replies: replies })
        })
      }
    })
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url
    wx.previewImage({
      current: url,
      urls: this.data.post.images || [url]
    })
  }
})
