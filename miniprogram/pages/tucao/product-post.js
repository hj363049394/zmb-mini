const db = wx.cloud.database()

// 反馈类型标签定义
var tagOptions = [
  { key: 'suggestion', name: '功能建议', icon: '💡' },
  { key: 'experience', name: '体验问题', icon: '⚠️' },
  { key: 'bug', name: 'Bug反馈', icon: '🐛' },
  { key: 'other', name: '其他', icon: '📌' }
];

Page({
  data: {
    tags: tagOptions,
    selectedTag: '',
    content: '',
    contentLength: 0,
    images: [],
    submitting: false,
    // 吐槽功能开关（与 app.globalData.tucaoEnabled 同步，控制提交按钮显隐）
    tucaoEnabled: true
  },

  onLoad: function() {
    // 读取吐槽功能开关：关闭时隐藏提交按钮（审核期间暂时隐藏，资质通过后置 true 恢复）
    var tucaoEnabled = getApp().globalData.tucaoEnabled !== false;
    this.setData({ tucaoEnabled: tucaoEnabled });
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  selectTag: function(e) {
    var key = e.currentTarget.dataset.key;
    this.setData({ selectedTag: this.data.selectedTag === key ? '' : key });
  },

  onContentInput: function(e) {
    this.setData({ content: e.detail.value, contentLength: e.detail.value.length })
  },

  chooseImage: function() {
    var that = this
    wx.chooseMedia({
      count: 3 - that.data.images.length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        if (that._isUnloaded) return
        var tempFiles = res.tempFiles.map(function(f) { return f.tempFilePath })
        var images = that.data.images.concat(tempFiles)
        that.setData({ images: images })
      }
    })
  },

  deleteImage: function(e) {
    var index = e.currentTarget.dataset.index
    var images = this.data.images
    images.splice(index, 1)
    this.setData({ images: images })
  },

  submitPost: function() {
    var that = this

    // 防御：吐槽功能关闭时禁止提交（防止通过直接访问页面 URL 绕过入口限制）
    if (getApp().globalData.tucaoEnabled === false) {
      getApp().showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区,完成后会重新开放,敬请期待后续版本~'
      );
      return;
    }

    // 校验
    if (!that.data.selectedTag) {
      wx.showToast({ title: '请选择反馈类型', icon: 'none' })
      return
    }
    if (!that.data.content || that.data.content.trim().length < 10) {
      wx.showToast({ title: '吐槽内容至少10个字', icon: 'none' })
      return
    }

    that.setData({ submitting: true })

    // 内容安全检测
    var openid = getApp().globalData.openid || ''
    var checkContent = that.data.content.trim()

    var checkPromise
    if (openid && openid !== 'local_dev_user') {
      checkPromise = getApp().callCloudFunction('contentCheck', {
        content: checkContent,
        scene: 2,
        openid: openid
      })
    } else {
      checkPromise = Promise.resolve({ code: 0 })
    }

    checkPromise.then(function(checkResult) {
      if (that._isUnloaded) return
      if (checkResult && checkResult.code === 1) {
        wx.showModal({
          title: '内容审核未通过',
          content: checkResult.msg || '内容包含违规信息，请修改后重新发布',
          showCancel: false
        })
        that.setData({ submitting: false })
        return Promise.reject('__CONTENT_CHECK_FAILED__')
      }

      // 获取用户资料
      var localProfile = wx.getStorageSync('userProfile') || {}
      var profilePromise
      if (localProfile.nickName && localProfile.nickName !== '装修小白') {
        profilePromise = Promise.resolve({
          data: [{ nickName: localProfile.nickName, avatarUrl: localProfile.avatarUrl || '' }]
        })
      } else if (openid && openid !== 'local_dev_user') {
        profilePromise = db.collection('users').where({ _openid: openid }).get()
      } else {
        profilePromise = Promise.resolve({ data: [] })
      }

      // 上传图片
      var uploadPromises = []
      if (that.data.images.length > 0) {
        that.data.images.forEach(function(imgPath) {
          uploadPromises.push(
            wx.cloud.uploadFile({
              cloudPath: 'product_tucao/' + Date.now() + '_' + Math.random().toString(36).substr(2, 9) + '.jpg',
              filePath: imgPath
            }).then(res => res.fileID)
          )
        })
      }

      return Promise.all([profilePromise, Promise.all(uploadPromises)])
    }).then(function(results) {
      var profileData = results[0]
      var fileIDs = results[1]

      // 图片内容安全检测（公开场景必接）
      return getApp().checkImagesContent(fileIDs).then(function(passed) {
        if (that._isUnloaded) return
        if (!passed) {
          wx.showModal({
            title: '内容审核未通过',
            content: '图片包含违规信息，请更换后重新发布',
            showCancel: false
          })
          that.setData({ submitting: false })
          return Promise.reject('__CONTENT_CHECK_FAILED__')
        }
        return [profileData, fileIDs]
      })
    }).then(function(results) {
      var profileData = results[0]
      var fileIDs = results[1]

      var nickname = '匿名用户'
      var avatarUrl = ''
      if (profileData.data && profileData.data.length > 0) {
        nickname = profileData.data[0].nickName || '匿名用户'
        avatarUrl = profileData.data[0].avatarUrl || ''
      }

      var postData = {
        tag: that.data.selectedTag,
        content: that.data.content.trim(),
        images: fileIDs,
        status: 'pending',
        likes: 0,
        likeUsers: [],
        officialReply: null,
        authorNickname: nickname,
        authorAvatar: avatarUrl,
        replyCount: 0,
        postStatus: 'normal',
        createTime: Date.now()
      }

      that._retryPostData = postData
      return db.collection('product_tucao').add({ data: postData })
    }).then(function() {
      if (that._isUnloaded) return
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(function() {
        wx.navigateBack()
      }, 1500)
    }).catch(function(err) {
      if (that._isUnloaded) return
      if (err === '__CONTENT_CHECK_FAILED__') return
      console.error('提交失败:', err)

      // 集合不存在时，尝试初始化后重试
      if (err.errCode === -502005) {
        wx.showLoading({ title: '初始化中...' })
        wx.cloud.callFunction({
          name: 'initProductTucao',
          success: function() {
            if (that._isUnloaded) return
            wx.hideLoading()
            // 重试提交
            db.collection('product_tucao').add({ data: that._retryPostData }).then(function() {
              if (that._isUnloaded) return
              wx.showToast({ title: '提交成功', icon: 'success' })
              setTimeout(function() { wx.navigateBack() }, 1500)
            }).catch(function() {
              if (that._isUnloaded) return
              wx.showToast({ title: '提交失败，请重试', icon: 'none', duration: 3000 })
              that.setData({ submitting: false })
            })
          },
          fail: function() {
            if (that._isUnloaded) return
            wx.hideLoading()
            wx.showModal({
              title: '需要初始化',
              content: '请先在云开发控制台部署 initProductTucao 云函数并调用一次，或手动创建 product_tucao、announcements、config 三个集合',
              showCancel: false
            })
            that.setData({ submitting: false })
          }
        })
        return
      }

      wx.showToast({ title: '提交失败，请重试', icon: 'none', duration: 3000 })
      that.setData({ submitting: false })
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
