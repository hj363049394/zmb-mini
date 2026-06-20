const db = wx.cloud.database()

Page({
  data: {
    categories: [
      { key: '', name: '全部' },
      { key: 'material', name: '材料坑' },
      { key: 'construction', name: '施工坑' },
      { key: 'design', name: '设计坑' },
      { key: 'contract', name: '合同坑' },
      { key: 'aftercare', name: '售后坑' },
      { key: 'other', name: '其他' }
    ],
    currentCategory: '',
    sortOrder: 'latest',
    posts: [],
    loading: true,
    hasMore: true,
    pageSize: 10,
    page: 0
  },

  onLoad: function() {
    this.loadPosts()
  },

  onShow: function() {
    // 每次显示时刷新列表（从发帖页返回时）
    this.setData({
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts()
  },

  onPullDownRefresh: function() {
    this.setData({
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts(function() {
      wx.stopPullDownRefresh()
    })
  },

  switchCategory: function(e) {
    var key = e.currentTarget.dataset.key
    if (key === this.data.currentCategory) return
    this.setData({
      currentCategory: key,
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts()
  },

  switchSort: function(e) {
    var sort = e.currentTarget.dataset.sort
    if (sort === this.data.sortOrder) return
    this.setData({
      sortOrder: sort,
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts()
  },

  loadPosts: function(callback) {
    var that = this
    that.setData({ loading: true })

    var orderField = that.data.sortOrder === 'hot' ? 'usefulCount' : 'createTime'
    var orderDir = 'desc'

    var query = db.collection('tucao_posts')
      .where({ status: 'normal' })
      .orderBy(orderField, orderDir)
      .limit(that.data.pageSize)

    if (that.data.currentCategory) {
      query = db.collection('tucao_posts')
        .where({
          status: 'normal',
          category: that.data.currentCategory
        })
        .orderBy(orderField, orderDir)
        .limit(that.data.pageSize)
    }

    query.skip(that.data.page * that.data.pageSize).get().then(res => {
      var list = res.data || []
      // 格式化数据
      list = list.map(function(item) {
        return that.formatPost(item)
      })

      // 使用云函数获取每个帖子的回应数量（绕过权限限制）
      var postIds = list.map(function(item) { return item._id })
      if (postIds.length > 0) {
        console.log('[吐槽列表] 准备获取回应数量，帖子ID:', postIds)
        
        wx.cloud.callFunction({
          name: 'getTucaoReplyCount',
          data: {
            postIds: postIds
          }
        }).then(function(replyRes) {
          console.log('[吐槽列表] 云函数返回结果:', replyRes)
          var replyCountMap = (replyRes.result && replyRes.result.data) || {}
          console.log('[吐槽列表] 回应数量映射:', replyCountMap)
          
          // 更新帖子的回应数量
          list.forEach(function(item) {
            item.replyCount = replyCountMap[item._id] || 0
          })
          
          var posts = that.data.page === 0 ? list : that.data.posts.concat(list)
          that.setData({
            posts: posts,
            loading: false,
            hasMore: list.length >= that.data.pageSize,
            page: that.data.page + 1
          })
          if (callback) callback()
        }).catch(function(err) {
          console.error('[吐槽列表] 获取回应数量失败:', err)
          // 降级：使用数据库中的 replyCount 字段
          var posts = that.data.page === 0 ? list : that.data.posts.concat(list)
          that.setData({
            posts: posts,
            loading: false,
            hasMore: list.length >= that.data.pageSize,
            page: that.data.page + 1
          })
          if (callback) callback()
        })
      } else {
        var posts = that.data.page === 0 ? list : that.data.posts.concat(list)
        that.setData({
          posts: posts,
          loading: false,
          hasMore: list.length >= that.data.pageSize,
          page: that.data.page + 1
        })
        if (callback) callback()
      }
    }).catch(err => {
      console.error('加载帖子失败:', err)
      that.setData({ loading: false })
      if (callback) callback()
    })
  },

  formatPost: function(item) {
    // 计算时间差
    var now = Date.now()
    var diff = now - item.createTime
    var timeAgo = ''
    if (diff < 60000) {
      timeAgo = '刚刚'
    } else if (diff < 3600000) {
      timeAgo = Math.floor(diff / 60000) + '分钟前'
    } else if (diff < 86400000) {
      timeAgo = Math.floor(diff / 3600000) + '小时前'
    } else {
      timeAgo = Math.floor(diff / 86400000) + '天前'
    }

    // 分类名称映射
    var categoryMap = {
      material: '材料坑',
      construction: '施工坑',
      design: '设计坑',
      contract: '合同坑',
      aftercare: '售后坑',
      other: '其他'
    }

    item.timeAgo = timeAgo
    item.categoryName = categoryMap[item.category] || '其他'

    // 检查当前用户是否已投票
    item.hasVoted = false

    return item
  },

  goDetail: function(e) {
    var id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/tucao/detail?id=' + id
    })
  },

  goPost: function() {
    // 先检查是否设置了昵称
    this.checkProfile(function(hasProfile) {
      if (hasProfile) {
        wx.navigateTo({ url: '/pages/tucao/post' })
      }
    })
  },

  checkProfile: function(callback) {
    var that = this
    var openid = getApp().globalData.openid || ''

    // 1. 先检查本地是否已设置昵称
    var localProfile = wx.getStorageSync('userProfile') || {}
    if (localProfile.nickName && localProfile.nickName !== '装修小白') {
      callback(true)
      return
    }

    // 2. 本地没有，检查云端 users 集合中是否有 nickName
    if (!openid || openid === 'local_dev_user') {
      that.showProfileModal()
      callback(false)
      return
    }

    db.collection('users').where({
      _openid: openid
    }).get().then(res => {
      if (res.data.length > 0 && res.data[0].nickName) {
        // 云端有昵称，同步到本地
        var profile = res.data[0]
        var cached = wx.getStorageSync('userProfile') || {}
        cached.nickName = profile.nickName
        cached.avatarUrl = profile.avatarUrl || ''
        wx.setStorageSync('userProfile', cached)
        callback(true)
      } else {
        that.showProfileModal()
        callback(false)
      }
    }).catch(err => {
      callback(true) // 出错也允许继续
    })
  },

  showProfileModal: function() {
    wx.showModal({
      title: '设置你的身份',
      content: '发表吐槽前需要先设置昵称和头像',
      confirmText: '去设置',
      success: function(modalRes) {
        if (modalRes.confirm) {
          wx.switchTab({ url: '/pages/mine/index' })
        }
      }
    })
  },

  toggleUseful: function(e) {
    var that = this
    var postId = e.currentTarget.dataset.id
    var openid = getApp().globalData.openid || ''

    // 检查是否已投票
    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: postId,
      targetType: 'post'
    }).count().then(res => {
      if (res.total > 0) {
        // 取消投票
        db.collection('tucao_useful').where({
          _openid: openid,
          targetId: postId,
          targetType: 'post'
        }).remove().then(() => {
          // 更新帖子有用数-1
          db.collection('tucao_posts').doc(postId).update({
            data: { usefulCount: db.command.inc(-1) }
          })
          // 更新本地状态
          var posts = that.data.posts
          for (var i = 0; i < posts.length; i++) {
            if (posts[i]._id === postId) {
              posts[i].hasVoted = false
              posts[i].usefulCount = (posts[i].usefulCount || 1) - 1
              break
            }
          }
          that.setData({ posts: posts })
          wx.showToast({ title: '已取消', icon: 'none' })
        })
      } else {
        // 投票
        db.collection('tucao_useful').add({
          data: {
            targetId: postId,
            targetType: 'post',
            createTime: Date.now()
          }
        }).then(() => {
          db.collection('tucao_posts').doc(postId).update({
            data: { usefulCount: db.command.inc(1) }
          })
          var posts = that.data.posts
          for (var i = 0; i < posts.length; i++) {
            if (posts[i]._id === postId) {
              posts[i].hasVoted = true
              posts[i].usefulCount = (posts[i].usefulCount || 0) + 1
              break
            }
          }
          that.setData({ posts: posts })
          wx.showToast({ title: '已标记有用', icon: 'none' })
        })
      }
    })
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url
    wx.previewImage({
      current: url,
      urls: [url]
    })
  },

  onReachBottom: function() {
    if (!this.data.loading && this.data.hasMore) {
      this.loadPosts()
    }
  }
})
