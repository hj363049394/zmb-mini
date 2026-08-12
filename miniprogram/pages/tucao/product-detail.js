const db = wx.cloud.database()

// 反馈类型名称映射
var tagNameMap = {
  suggestion: '功能建议',
  experience: '体验问题',
  bug: 'Bug反馈',
  other: '其他'
};

Page({
  data: {
    postId: '',
    post: null,
    replies: [],
    replyContent: '',
    loadingReplies: true,
    replySending: false,
    officialReplySending: false,
    hasLiked: false,
    // 管理员相关
    isAdmin: false,
    showReplyForm: false,
    replyFormData: {
      content: '',
      plan: '',
      planVersion: '',
      planDate: ''
    }
  },

  onLoad: function(options) {
    if (options.id) {
      this.setData({ postId: options.id })
      this.loadPost()
      this.loadReplies()
      this.checkLiked()
      this.checkAdmin()
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadPost: function() {
    var that = this
    db.collection('product_tucao').doc(that.data.postId).get().then(res => {
      if (that._isUnloaded) return
      var post = res.data
      if (!post) {
        wx.showToast({ title: '帖子不存在', icon: 'none' })
        return
      }

      // 格式化
      var diff = Date.now() - post.createTime
      var timeAgo = diff < 60000 ? '刚刚' :
                     diff < 3600000 ? Math.floor(diff / 60000) + '分钟前' :
                     diff < 86400000 ? Math.floor(diff / 3600000) + '小时前' :
                     Math.floor(diff / 86400000) + '天前'

      post.tagName = tagNameMap[post.tag] || '其他'
      post.timeAgo = timeAgo

      // 状态标签
      if (post.status === 'shipped' && post.officialReply && post.officialReply.shippedVersion) {
        post.statusText = '🚀 ' + post.officialReply.shippedVersion
      } else if (post.status === 'replied') {
        post.statusText = '✓ 已回音'
      } else {
        post.statusText = '⏳ 待回音'
      }

      that.setData({ post: post })
    }).catch(err => {
      if (that._isUnloaded) return
      console.error('加载帖子失败:', err)
      wx.showToast({ title: '加载失败', icon: 'none' })
    })
  },

  loadReplies: function() {
    var that = this
    db.collection('tucao_replies')
      .where({ postId: that.data.postId, postType: 'product', status: 'normal' })
      .orderBy('createTime', 'asc')
      .get().then(res => {
        if (that._isUnloaded) return
        var replies = (res.data || []).map(function(item) {
          var d = Date.now() - item.createTime
          item.timeAgo = d < 3600000 ? Math.floor(d / 60000) + '分钟前' :
                         d < 86400000 ? Math.floor(d / 3600000) + '小时前' :
                         Math.floor(d / 86400000) + '天前'
          return item
        })
        that.setData({ replies: replies, loadingReplies: false })
      }).catch(err => {
        if (that._isUnloaded) return
        that.setData({ loadingReplies: false })
      })
  },

  checkLiked: function() {
    var that = this
    var openid = getApp().globalData.openid || ''
    if (!openid) return
    var post = that.data.post
    if (!post) return
    var likeUsers = post.likeUsers || []
    that.setData({ hasLiked: likeUsers.indexOf(openid) !== -1 })
  },

  checkAdmin: function() {
    var that = this
    var openid = getApp().globalData.openid || ''

    // 统一通过云函数检查管理员身份（服务端获取真实openid）
    wx.cloud.callFunction({
      name: 'productTucao',
      data: { action: 'checkAdmin' }
    }).then(function(res) {
      if (that._isUnloaded) return
      console.log('checkAdmin结果:', JSON.stringify(res.result))
      if (res.result && res.result.code === 0) {
        that.setData({ isAdmin: res.result.isAdmin })
        if (!res.result.isAdmin) {
          console.log('当前openid:', res.result.openid, '不在管理员白名单中')
        }
      } else {
        console.log('checkAdmin失败:', JSON.stringify(res.result))
      }
    }).catch(function(err) {
      if (that._isUnloaded) return
      console.error('管理员检查云函数调用失败:', err)
      // 云函数失败时，尝试本地查询
      if (openid && openid !== 'local_dev_user') {
        db.collection('config').doc('admin_config').get().then(res => {
          if (that._isUnloaded) return
          var adminOpenids = res.data.adminOpenids || []
          that.setData({ isAdmin: adminOpenids.indexOf(openid) !== -1 })
        }).catch(function(err2) {
          console.error('config集合查询也失败:', err2)
        })
      }
    })
  },

  toggleLike: function() {
    var that = this
    var openid = getApp().globalData.openid || ''
    if (!openid) return

    var post = that.data.post
    var likeUsers = post.likeUsers || []
    var hasLiked = that.data.hasLiked

    if (hasLiked) {
      // 取消点赞
      var newLikeUsers = likeUsers.filter(function(id) { return id !== openid })
      db.collection('product_tucao').doc(that.data.postId).update({
        data: {
          likes: db.command.inc(-1),
          likeUsers: newLikeUsers
        }
      })
      post.likes = (post.likes || 1) - 1
      post.likeUsers = newLikeUsers
      that.setData({ hasLiked: false, post: post })
    } else {
      // 点赞
      likeUsers.push(openid)
      db.collection('product_tucao').doc(that.data.postId).update({
        data: {
          likes: db.command.inc(1),
          likeUsers: likeUsers
        }
      })
      post.likes = (post.likes || 0) + 1
      post.likeUsers = likeUsers
      that.setData({ hasLiked: true, post: post })
      wx.showToast({ title: '已点赞', icon: 'none' })
    }
  },

  onReplyInput: function(e) {
    this.setData({ replyContent: e.detail.value })
  },

  submitReply: function() {
    var that = this
    // 防重复提交：发送中直接拦截
    if (that.data.replySending) return
    var content = that.data.replyContent.trim()

    if (content.length < 5) {
      wx.showToast({ title: '回应至少5个字', icon: 'none' })
      return
    }

    // 加锁 + 即时反馈
    that.setData({ replySending: true })
    wx.showLoading({ title: '发送中...', mask: true })

    var openid = getApp().globalData.openid || ''
    var localProfile = wx.getStorageSync('userProfile') || {}

    if (localProfile.nickName && localProfile.nickName !== '装修小白') {
      that.doSubmitReply(content, localProfile.nickName, localProfile.avatarUrl || '')
      return
    }

    if (!openid || openid === 'local_dev_user') {
      wx.hideLoading()
      that.setData({ replySending: false })
      wx.showModal({
        title: '需要设置身份',
        content: '回应需要先设置昵称和头像',
        confirmText: '去设置',
        success: function(m) {
          if (m.confirm) wx.switchTab({ url: '/pages/mine/index' })
        }
      })
      return
    }

    db.collection('users').where({ _openid: openid }).get().then(function(res) {
      if (that._isUnloaded) return
      if (res.data.length > 0 && res.data[0].nickName) {
        var profile = res.data[0]
        var cached = wx.getStorageSync('userProfile') || {}
        cached.nickName = profile.nickName
        cached.avatarUrl = profile.avatarUrl || ''
        wx.setStorageSync('userProfile', cached)
        that.doSubmitReply(content, profile.nickName, profile.avatarUrl || '')
      } else {
        wx.hideLoading()
        that.setData({ replySending: false })
        wx.showModal({
          title: '需要设置身份',
          content: '回应需要先设置昵称和头像',
          confirmText: '去设置',
          success: function(m) {
            if (m.confirm) wx.switchTab({ url: '/pages/mine/index' })
          }
        })
      }
    }).catch(function(err) {
      if (that._isUnloaded) return
      wx.hideLoading()
      that.setData({ replySending: false })
      console.error('检查身份失败:', err)
      wx.showToast({ title: '发送失败', icon: 'none' })
    })
  },

  doSubmitReply: function(content, nickname, avatarUrl) {
    var that = this

    var openid = getApp().globalData.openid || ''
    var checkPromise
    if (openid && openid !== 'local_dev_user') {
      checkPromise = getApp().callCloudFunction('contentCheck', {
        content: content, scene: 2, openid: openid
      })
    } else {
      checkPromise = Promise.resolve({ code: 0 })
    }

    checkPromise.then(function(checkResult) {
      if (that._isUnloaded) return
      if (checkResult && checkResult.code === 1) {
        wx.hideLoading()
        that.setData({ replySending: false })
        wx.showModal({
          title: '内容审核未通过',
          content: checkResult.msg || '内容包含违规信息，请修改后重新发布',
          showCancel: false
        })
        return
      }

      return db.collection('tucao_replies').add({
        data: {
          postId: that.data.postId,
          postType: 'product',
          content: content,
          usefulCount: 0,
          authorNickname: nickname,
          authorAvatar: avatarUrl,
          status: 'normal',
          createTime: Date.now()
        }
      })
    }).then(function() {
      if (that._isUnloaded) return
      if (!arguments.length) return

      // 更新帖子回应数
      db.collection('product_tucao').doc(that.data.postId).update({
        data: { replyCount: db.command.inc(1) }
      })

      that.setData({ replyContent: '' })
      wx.hideLoading()
      that.setData({ replySending: false })
      wx.showToast({ title: '回应成功', icon: 'none' })
      that.loadReplies()

      var post = that.data.post
      post.replyCount = (post.replyCount || 0) + 1
      that.setData({ post: post })
    }).catch(function(err) {
      if (that._isUnloaded) return
      console.error('回应失败:', err)
      wx.hideLoading()
      that.setData({ replySending: false })
      wx.showToast({ title: '发送失败', icon: 'none' })
    })
  },

  // 管理员回音功能
  showOfficialReplyForm: function() {
    this.setData({ showReplyForm: true })
  },

  hideOfficialReplyForm: function() {
    this.setData({ showReplyForm: false })
  },

  onReplyFormInput: function(e) {
    var field = e.currentTarget.dataset.field
    var data = this.data.replyFormData
    data[field] = e.detail.value
    this.setData({ replyFormData: data })
  },

  submitOfficialReply: function() {
    var that = this
    // 防重复提交
    if (that.data.officialReplySending) return
    var formData = that.data.replyFormData

    if (!formData.content || !formData.content.trim()) {
      wx.showToast({ title: '请填写回音内容', icon: 'none' })
      return
    }

    that.setData({ officialReplySending: true })
    wx.showLoading({ title: '提交中...', mask: true })

    var replyData = {
      content: formData.content.trim(),
      plan: formData.plan.trim(),
      planVersion: formData.planVersion.trim(),
      planDate: formData.planDate.trim(),
      shippedVersion: '',
      replyDate: new Date().toISOString().split('T')[0]
    }

    var updateData = {
      status: 'replied',
      officialReply: db.command.set(replyData)
    }
    // 首次回音时同步增加回应计数（列表页角标依据 replyCount 字段）
    // 后续"标记上线"不算新增回应，不重复 +1
    var curPost = that.data.post
    if (curPost && curPost.status !== 'replied' && curPost.status !== 'shipped') {
      updateData.replyCount = db.command.inc(1)
    }

    db.collection('product_tucao').doc(that.data.postId).update({
      data: updateData
    }).then(function() {
      if (that._isUnloaded) return
      wx.hideLoading()
      that.setData({ officialReplySending: false })
      wx.showToast({ title: '回音已提交', icon: 'success' })
      that.setData({ showReplyForm: false })
      that.loadPost()
    }).catch(function(err) {
      if (that._isUnloaded) return
      wx.hideLoading()
      that.setData({ officialReplySending: false })
      console.error('提交回音失败:', err)
      wx.showToast({ title: '提交失败', icon: 'none' })
    })
  },

  // 管理员补充实际上线版本
  markShipped: function() {
    var that = this
    wx.showModal({
      title: '标记已上线',
      content: '请输入实际上线版本号',
      editable: true,
      placeholderText: '如 V1.8',
      success: function(res) {
        if (res.confirm && res.content && res.content.trim()) {
          var version = res.content.trim()
          var post = that.data.post
          var officialReply = post.officialReply || {}
          officialReply.shippedVersion = version

          db.collection('product_tucao').doc(that.data.postId).update({
            data: {
              status: 'shipped',
              officialReply: db.command.set(officialReply)
            }
          }).then(function() {
            if (that._isUnloaded) return
            wx.showToast({ title: '已标记上线', icon: 'success' })
            that.loadPost()
          })
        }
      }
    })
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url
    wx.previewImage({
      current: url,
      urls: this.data.post.images || [url]
    })
  },

  onImageError: function(e) {
    console.warn('图片加载失败:', e.detail)
  },

  stopPropagation: function() {},

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '来「装明白」社区，和装友一起避坑交流',
      path: '/pages/tucao/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '来「装明白」社区，和装友一起避坑交流',
      query: ''
    };
  }
})
