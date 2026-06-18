const db = wx.cloud.database()

Page({
  data: {
    categories: [
      { key: 'material', name: '材料坑' },
      { key: 'construction', name: '施工坑' },
      { key: 'design', name: '设计坑' },
      { key: 'contract', name: '合同坑' },
      { key: 'aftercare', name: '售后坑' },
      { key: 'other', name: '其他' }
    ],
    stages: ['拆改', '水电', '瓦工', '木工', '油工', '安装'],
    partialStages: ['局部拆除', '水电', '防水', '瓦工', '安装'],
    luxuryStages: ['墙面翻新', '灯具更换', '卫浴更换', '软装'],
    selectedCategory: '',
    selectedStage: '',
    content: '',
    contentLength: 0,
    advice: '',
    adviceLength: 0,
    images: [],
    isAnonymous: true,
    submitting: false
  },

  onLoad: function() {
    // 根据装修类型动态设置阶段选项
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var stages = this.data.stages;
    if (decorationType === 'partial') {
      stages = this.data.partialStages;
    } else if (decorationType === 'luxury') {
      stages = this.data.luxuryStages;
    }
    this.setData({ stages: stages });
  },

  selectCategory: function(e) {
    this.setData({ selectedCategory: e.currentTarget.dataset.key })
  },

  selectStage: function(e) {
    var stage = e.currentTarget.dataset.stage
    this.setData({ selectedStage: this.data.selectedStage === stage ? '' : stage })
  },

  onContentInput: function(e) {
    this.setData({ content: e.detail.value, contentLength: e.detail.value.length })
  },

  onAdviceInput: function(e) {
    this.setData({ advice: e.detail.value, adviceLength: e.detail.value.length })
  },

  chooseImage: function() {
    var that = this
    wx.chooseMedia({
      count: 3 - that.data.images.length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function(res) {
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

  toggleAnonymous: function() {
    this.setData({ isAnonymous: !this.data.isAnonymous })
  },

  submitPost: function() {
    var that = this

    // 校验
    if (!that.data.selectedCategory) {
      wx.showToast({ title: '请选择分类', icon: 'none' })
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
    if (that.data.advice && that.data.advice.trim()) {
      checkContent = checkContent + ' ' + that.data.advice.trim()
    }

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
      if (checkResult && checkResult.code === 1) {
        // 内容违规
        wx.showModal({
          title: '内容审核未通过',
          content: checkResult.msg || '内容包含违规信息，请修改后重新发布',
          showCancel: false
        })
        that.setData({ submitting: false })
        return
      }

      // 获取用户资料：优先本地，其次云端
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
              cloudPath: 'tucao/' + Date.now() + '_' + Math.random().toString(36).substr(2, 9) + '.jpg',
              filePath: imgPath
            }).then(res => res.fileID)
          )
        })
      }

      return Promise.all([profilePromise, Promise.all(uploadPromises)])
    }).then(function(results) {
      if (!results) return // 内容检测未通过时 results 为 undefined

      var profileData = results[0]
      var fileIDs = results[1]

      var nickname = '匿名用户'
      var avatarUrl = ''
      if (profileData.data && profileData.data.length > 0) {
        nickname = profileData.data[0].nickName || '匿名用户'
        avatarUrl = profileData.data[0].avatarUrl || ''
      }

      var postData = {
        category: that.data.selectedCategory,
        stage: that.data.selectedStage,
        content: that.data.content.trim(),
        advice: that.data.advice.trim(),
        images: fileIDs,
        usefulCount: 0,
        replyCount: 0,
        isAnonymous: that.data.isAnonymous,
        authorNickname: that.data.isAnonymous ? '' : nickname,
        authorAvatar: that.data.isAnonymous ? '' : avatarUrl,
        status: 'normal',
        createTime: Date.now()
      }

      return db.collection('tucao_posts').add({ data: postData })
    }).then(function() {
      if (!arguments.length) return // 内容检测未通过
      wx.showToast({ title: '发布成功', icon: 'success' })
      setTimeout(function() {
        wx.navigateBack()
      }, 1500)
    }).catch(function(err) {
      console.error('发布失败:', err)
      var errMsg = '发布失败，请重试'
      if (err && err.errCode) {
        errMsg = '发布失败(' + err.errCode + ')'
      } else if (err && err.message) {
        errMsg = '发布失败: ' + err.message
      }
      wx.showToast({ title: errMsg, icon: 'none', duration: 3000 })
      that.setData({ submitting: false })
    })
  }
})
