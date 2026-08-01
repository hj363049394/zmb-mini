const db = wx.cloud.database()

// subToStage反向映射表（用于旧数据兼容）
var subToStage = {};
var stagesData = require('../../data/stages.js');
(function() {
  var types = ['rough', 'second', 'partial', 'luxury'];
  types.forEach(function(type) {
    var stages = stagesData.getStages(type);
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        subToStage[sub.name] = stage.name;
      });
    });
  });
})();

Page({
  data: {
    postId: '',
    post: null,
    replies: [],
    hasVoted: false,
    replyContent: '',
    loadingReplies: true,
    replySending: false
  },

  onLoad: function(options) {
    if (options.id) {
      this.setData({ postId: options.id })
      this.loadPost()
      this.loadReplies()
      this.checkVoted()
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadPost: function() {
    var that = this
    db.collection('tucao_posts').doc(that.data.postId).get().then(res => {
      if (that._isUnloaded) return
      var post = res.data
      if (!post) {
        wx.showToast({ title: '帖子不存在', icon: 'none' })
        return
      }

      // 格式化
      var tagMap = {
        material: '材料坑', construction: '施工坑', design: '设计坑',
        contract: '合同坑', aftercare: '售后坑', other: '其他'
      }
      // 兼容旧数据
      var tagKey = post.tag || post.category || 'other';
      var tagName = tagMap[tagKey] || '其他';

      // 兼容旧数据：subStage和stage
      var subStageName = post.subStage || '';
      var stageName = post.stage || '';
      var decorationType = wx.getStorageSync('decoration_type') || 'rough';

      // 优先通过 stage_id 反查当前阶段名（保证重命名后显示最新名）
      if (post.stage_id) {
        var resolvedName = stagesData.resolveNameById(post.stage_id, decorationType);
        if (resolvedName) {
          stageName = resolvedName;
        }
      }
      // 优先通过 sub_stage_id 反查当前子阶段名
      if (post.sub_stage_id) {
        var resolvedSubName = stagesData.resolveNameById(post.sub_stage_id, decorationType);
        if (resolvedSubName) {
          subStageName = resolvedSubName;
        }
      }

      // 旧数据中stage字段存的是子阶段名（如"水电"），需要迁移
      if (!subStageName && stageName && subToStage[stageName]) {
        subStageName = stageName;
        stageName = subToStage[stageName];
      }

      var diff = Date.now() - post.createTime
      var timeAgo = diff < 60000 ? '刚刚' :
                     diff < 3600000 ? Math.floor(diff / 60000) + '分钟前' :
                     diff < 86400000 ? Math.floor(diff / 3600000) + '小时前' :
                     Math.floor(diff / 86400000) + '天前'
      post.tagName = tagName
      post.subStageName = subStageName
      post.stageName = stageName
      post.timeAgo = timeAgo

      that.setData({ post: post })
      wx.setNavigationBarTitle({ title: (subStageName || stageName || '吐槽') + '吐槽' })
    }).catch(err => {
      if (that._isUnloaded) return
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
        if (that._isUnloaded) return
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
        if (that._isUnloaded) return
        that.setData({ loadingReplies: false })
      })
  },

  checkVoted: function() {
    var that = this
    var openid = getApp().globalData.openid || ''
    if (!openid) return
    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: that.data.postId,
      targetType: 'post'
    }).count().then(res => {
      if (that._isUnloaded) return
      that.setData({ hasVoted: res.total > 0 })
    })
  },

  toggleUseful: function() {
    var that = this
    var openid = getApp().globalData.openid || ''

    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: that.data.postId,
      targetType: 'post'
    }).count().then(res => {
      if (that._isUnloaded) return
      if (res.total > 0) {
        db.collection('tucao_useful').where({
          _openid: openid,
          targetId: that.data.postId,
          targetType: 'post'
        }).remove().then(() => {
          if (that._isUnloaded) return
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
          if (that._isUnloaded) return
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

    // 1. 先检查本地是否已设置昵称
    var localProfile = wx.getStorageSync('userProfile') || {}
    if (localProfile.nickName && localProfile.nickName !== '装修小白') {
      that.doSubmitReply(content, localProfile.nickName, localProfile.avatarUrl || '')
      return
    }

    // 2. 本地没有，检查云端
    if (!openid || openid === 'local_dev_user') {
      wx.hideLoading()
      that.setData({ replySending: false })
      wx.showModal({
        title: '需要设置身份',
        content: '回应需要先设置昵称和头像',
        confirmText: '去设置',
        success: function(m) {
          if (m.confirm) {
            wx.switchTab({ url: '/pages/mine/index' })
          }
        }
      })
      return
    }

    db.collection('users').where({ _openid: openid }).get().then(function(res) {
      if (that._isUnloaded) return
      if (res.data.length > 0 && res.data[0].nickName) {
        var profile = res.data[0]
        // 同步到本地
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
            if (m.confirm) {
              wx.switchTab({ url: '/pages/mine/index' })
            }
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

    // 内容安全检测
    var openid = getApp().globalData.openid || ''
    var checkPromise
    if (openid && openid !== 'local_dev_user') {
      checkPromise = getApp().callCloudFunction('contentCheck', {
        content: content,
        scene: 2,
        openid: openid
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
      if (!arguments.length) return // 内容检测未通过

      // 使用云函数更新回复数（确保有权限）
      wx.cloud.callFunction({
        name: 'tucaoReply',
        data: {
          action: 'updateReplyCount',
          postId: that.data.postId
        }
      }).then(function(res) {
        console.log('[吐槽回应] 云函数更新回复数:', res.result)
      }).catch(function(err) {
        console.error('[吐槽回应] 云函数调用失败:', err)
        // 降级方案：直接更新数据库
        db.collection('tucao_posts').doc(that.data.postId).update({
          data: { replyCount: db.command.inc(1) }
        }).then(function(updateRes) {
          console.log('[吐槽回应] 降级更新回复数成功:', updateRes)
        }).catch(function(updateErr) {
          console.error('[吐槽回应] 降级更新回复数失败:', updateErr)
        })
      })

      that.setData({ replyContent: '' })
      wx.hideLoading()
      that.setData({ replySending: false })
      wx.showToast({ title: '回应成功', icon: 'none' })

      // 刷新列表
      that.loadReplies()

      // 更新本地帖子回复数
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

  toggleReplyUseful: function(e) {
    var that = this
    var replyId = e.currentTarget.dataset.id
    var openid = getApp().globalData.openid || ''

    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: replyId,
      targetType: 'reply'
    }).count().then(res => {
      if (that._isUnloaded) return
      if (res.total > 0) {
        db.collection('tucao_useful').where({
          _openid: openid, targetId: replyId, targetType: 'reply'
        }).remove().then(() => {
          if (that._isUnloaded) return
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
          if (that._isUnloaded) return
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
  },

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
