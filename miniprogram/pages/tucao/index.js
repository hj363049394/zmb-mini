var stagesData = require('../../data/stages.js');
const db = wx.cloud.database()

// 坑类型标签定义
var tagOptions = [
  { key: '', name: '全部' },
  { key: 'material', name: '材料坑' },
  { key: 'construction', name: '施工坑' },
  { key: 'design', name: '设计坑' },
  { key: 'contract', name: '合同坑' },
  { key: 'aftercare', name: '售后坑' },
  { key: 'other', name: '其他' }
];

// 坑类型名称映射
var tagNameMap = {
  material: '材料坑',
  construction: '施工坑',
  design: '设计坑',
  contract: '合同坑',
  aftercare: '售后坑',
  other: '其他'
};

// subToStage反向映射表：子阶段名→阶段名（用于旧数据兼容）
var subToStage = {};
function buildSubToStageMap() {
  var types = ['rough', 'second', 'partial', 'luxury'];
  types.forEach(function(type) {
    var stages = stagesData.getStages(type);
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        subToStage[sub.name] = stage.name;
      });
    });
  });
}
buildSubToStageMap();

Page({
  data: {
    // 阶段+子阶段筛选
    stages: [],            // 阶段列表
    currentStageIndex: -1, // 选中的阶段索引，-1表示全部
    subStages: [],         // 当前阶段的子阶段列表
    currentSubStage: '',   // 选中的子阶段名称，空表示全部
    // 坑类型标签筛选
    tags: tagOptions,
    currentTag: '',
    // 排序
    sortOrder: 'latest',
    // 帖子列表
    posts: [],
    loading: true,
    hasMore: true,
    pageSize: 10,
    page: 0
  },

  onLoad: function() {
    // 根据装修类型动态获取阶段配置
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(decorationType);
    var stageList = stages.map(function(stage) {
      return {
        name: stage.name,
        icon: stage.icon,
        subStages: stage.sub_stages.map(function(sub) {
          return { name: sub.name, icon: sub.icon };
        })
      };
    });
    this.setData({ stages: stageList });
    this.loadPosts();
  },

  onShow: function() {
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

  // 选择阶段
  switchStage: function(e) {
    var index = e.currentTarget.dataset.index;
    var newIndex = this.data.currentStageIndex === index ? -1 : index;
    var subStages = [];
    if (newIndex >= 0) {
      subStages = this.data.stages[newIndex].subStages;
    }
    this.setData({
      currentStageIndex: newIndex,
      subStages: subStages,
      currentSubStage: '',
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts()
  },

  // 选择子阶段
  switchSubStage: function(e) {
    var name = e.currentTarget.dataset.name;
    this.setData({
      currentSubStage: this.data.currentSubStage === name ? '' : name,
      posts: [],
      page: 0,
      hasMore: true
    })
    this.loadPosts()
  },

  // 选择坑类型标签
  switchTag: function(e) {
    var key = e.currentTarget.dataset.key;
    if (key === this.data.currentTag) return;
    this.setData({
      currentTag: key,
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

    var db = wx.cloud.database()
    var _ = db.command

    // 构建查询条件
    var conditions = [{ status: 'normal' }]

    // 阶段筛选（需兼容旧数据：旧数据stage存的是子阶段名）
    if (that.data.currentStageIndex >= 0) {
      var stageName = that.data.stages[that.data.currentStageIndex].name;
      // 获取该阶段下所有子阶段名，用于兼容旧数据
      var subStageNames = that.data.stages[that.data.currentStageIndex].subStages.map(function(sub) {
        return sub.name;
      });
      // 新数据按stage匹配，旧数据按stage（存的是子阶段名）匹配
      conditions.push(_.or([
        { stage: stageName },
        { stage: _.in(subStageNames) }
      ]));
    }

    // 子阶段筛选
    if (that.data.currentSubStage) {
      conditions.push(_.or([
        { subStage: that.data.currentSubStage },
        { stage: that.data.currentSubStage }  // 兼容旧数据
      ]));
    }

    // 坑类型标签筛选
    if (that.data.currentTag) {
      conditions.push(_.or([
        { tag: that.data.currentTag },
        { category: that.data.currentTag }  // 兼容旧数据
      ]));
    }

    var whereClause = _.and(conditions)

    var query = db.collection('tucao_posts')
      .where(whereClause)
      .orderBy(orderField, orderDir)
      .limit(that.data.pageSize)

    query.skip(that.data.page * that.data.pageSize).get().then(res => {
      var list = res.data || []
      // 格式化数据
      list = list.map(function(item) {
        return that.formatPost(item)
      })

      // 使用云函数获取每个帖子的回应数量
      var postIds = list.map(function(item) { return item._id })
      if (postIds.length > 0) {
        wx.cloud.callFunction({
          name: 'getTucaoReplyCount',
          data: { postIds: postIds }
        }).then(function(replyRes) {
          var replyCountMap = (replyRes.result && replyRes.result.data) || {}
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

    // 兼容旧数据：如果没有tag字段但有category字段，用category作为tag
    var tagKey = item.tag || item.category || 'other';
    var tagName = tagNameMap[tagKey] || '其他';

    // 兼容旧数据：如果没有subStage字段但有stage字段（旧stage存的是子阶段名）
    var subStageName = item.subStage || '';
    var stageName = item.stage || '';

    // 如果没有subStage但有stage，尝试通过subToStage映射补全
    if (!subStageName && stageName) {
      // 旧数据中stage字段存的是子阶段名（如"水电"），需要迁移
      if (subToStage[stageName]) {
        subStageName = stageName;
        stageName = subToStage[stageName];
      }
    }

    item.timeAgo = timeAgo
    item.tagName = tagName
    item.tagKey = tagKey
    item.subStageName = subStageName
    item.stageName = stageName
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
    this.checkProfile(function(hasProfile) {
      if (hasProfile) {
        wx.navigateTo({ url: '/pages/tucao/post' })
      }
    })
  },

  checkProfile: function(callback) {
    var that = this
    var openid = getApp().globalData.openid || ''

    var localProfile = wx.getStorageSync('userProfile') || {}
    if (localProfile.nickName && localProfile.nickName !== '装修小白') {
      callback(true)
      return
    }

    if (!openid || openid === 'local_dev_user') {
      that.showProfileModal()
      callback(false)
      return
    }

    db.collection('users').where({
      _openid: openid
    }).get().then(res => {
      if (res.data.length > 0 && res.data[0].nickName) {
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
      callback(true)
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

    db.collection('tucao_useful').where({
      _openid: openid,
      targetId: postId,
      targetType: 'post'
    }).count().then(res => {
      if (res.total > 0) {
        db.collection('tucao_useful').where({
          _openid: openid,
          targetId: postId,
          targetType: 'post'
        }).remove().then(() => {
          db.collection('tucao_posts').doc(postId).update({
            data: { usefulCount: db.command.inc(-1) }
          })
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
