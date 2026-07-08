var stagesData = require('../../data/stages.js');
const db = wx.cloud.database()

// 坑类型标签定义（原6大分类降级为标签）
var tagOptions = [
  { key: 'material', name: '材料坑', icon: '🧱' },
  { key: 'construction', name: '施工坑', icon: '⚙️' },
  { key: 'design', name: '设计坑', icon: '📐' },
  { key: 'contract', name: '合同坑', icon: '📝' },
  { key: 'aftercare', name: '售后坑', icon: '🔧' },
  { key: 'other', name: '其他', icon: '📌' }
];

Page({
  data: {
    // 阶段+子阶段
    stages: [],           // 阶段列表（从stages.js获取）
    currentStageIndex: -1, // 选中的阶段索引
    subStages: [],        // 当前阶段的子阶段列表
    selectedSubStage: '',  // 选中的子阶段名称
    // 坑类型标签
    tags: tagOptions,
    selectedTag: '',      // 选中的标签key
    // 表单
    content: '',
    contentLength: 0,
    advice: '',
    adviceLength: 0,
    images: [],
    isAnonymous: false,
    submitting: false,
    // 吐槽功能开关（与 app.globalData.tucaoEnabled 同步，控制发表按钮显隐）
    tucaoEnabled: true
  },

  onLoad: function() {
    // 读取吐槽功能开关：关闭时隐藏发表按钮（审核期间暂时隐藏，资质通过后置 true 恢复）
    var tucaoEnabled = getApp().globalData.tucaoEnabled !== false;
    this.setData({ tucaoEnabled: tucaoEnabled });
    // 根据装修类型动态获取阶段配置
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(decorationType);
    // 保留阶段名称、id 和子阶段名称、id（id 用于写入 postData，全局唯一化）
    var stageList = stages.map(function(stage) {
      return {
        id: stage.id,
        name: stage.name,
        icon: stage.icon,
        subStages: stage.sub_stages.map(function(sub) {
          return { id: sub.id, name: sub.name, icon: sub.icon };
        })
      };
    });
    this.setData({ stages: stageList });
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 选择阶段
  selectStage: function(e) {
    var index = e.currentTarget.dataset.index;
    if (index === this.data.currentStageIndex) return;
    var stage = this.data.stages[index];
    this.setData({
      currentStageIndex: index,
      subStages: stage.subStages,
      selectedSubStage: ''  // 切换阶段时清空子阶段选择
    });
  },

  // 选择子阶段
  selectSubStage: function(e) {
    var name = e.currentTarget.dataset.name;
    this.setData({
      selectedSubStage: this.data.selectedSubStage === name ? '' : name
    });
  },

  // 选择坑类型标签
  selectTag: function(e) {
    var key = e.currentTarget.dataset.key;
    this.setData({ selectedTag: this.data.selectedTag === key ? '' : key });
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

  toggleAnonymous: function() {
    this.setData({ isAnonymous: !this.data.isAnonymous })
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
    if (that.data.currentStageIndex < 0) {
      wx.showToast({ title: '请选择阶段', icon: 'none' })
      return
    }
    if (!that.data.selectedSubStage) {
      wx.showToast({ title: '请选择子阶段', icon: 'none' })
      return
    }
    if (!that.data.selectedTag) {
      wx.showToast({ title: '请选择标签', icon: 'none' })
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
              cloudPath: 'tucao/' + Date.now() + '_' + Math.random().toString(36).substr(2, 9) + '.jpg',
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

      // 获取阶段和子阶段名称与 id（双写：stage_id 全局唯一 + stage_name 显示冗余）
      var selectedStage = that.data.stages[that.data.currentStageIndex]
      var stageName = selectedStage.name
      var stageId = selectedStage.id || ''
      var subStageName = that.data.selectedSubStage
      var subStageId = ''
      // 通过子阶段名反查 sub_stage_id
      for (var i = 0; i < selectedStage.subStages.length; i++) {
        if (selectedStage.subStages[i].name === subStageName) {
          subStageId = selectedStage.subStages[i].id || ''
          break
        }
      }

      var postData = {
        stage: stageName,           // 一级分类（阶段）名称
        stage_id: stageId,          // 一级分类（阶段）id，全局唯一
        subStage: subStageName,     // 二级分类（子阶段）名称
        sub_stage_id: subStageId,   // 二级分类（子阶段）id，全局唯一
        tag: that.data.selectedTag, // 坑类型标签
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
      if (that._isUnloaded) return
      wx.showToast({ title: '发布成功', icon: 'success' })
      setTimeout(function() {
        wx.navigateBack()
      }, 1500)
    }).catch(function(err) {
      if (that._isUnloaded) return
      // 内容审核未通过，静默处理（已在上游显示弹窗）
      if (err === '__CONTENT_CHECK_FAILED__') return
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
