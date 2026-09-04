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

// 产品吐槽反馈类型标签
var ptagOptions = [
  { key: '', name: '全部' },
  { key: 'suggestion', name: '功能建议' },
  { key: 'experience', name: '体验问题' },
  { key: 'bug', name: 'Bug反馈' },
  { key: 'other', name: '其他' }
];

// 产品吐槽反馈类型名称映射
var ptagNameMap = {
  suggestion: '功能建议',
  experience: '体验问题',
  bug: 'Bug反馈',
  other: '其他'
};

// 近期版本更新内容（基于代码提交记录提炼，从用户视角说明功能价值）
// 更新方式：版本发布后，将本次重要更新追加到数组顶部
var VERSION_UPDATES = [
  {
    version: 'V2.5.2',
    date: '2026-09-04',
    title: '案例广场互动升级',
    items: [
      '案例新增「装友点评」：每篇案例都能评论、回复，屋主答疑互动，看看装友怎么说',
      '「我的发布」全新上线：你发布的案例集中管理，有人评论未读提醒，一条不落',
      '我的发布按最新互动排序，正在讨论的案例自动靠前，热议一目了然',
      '灵感广场升级为「广场」：案例、吐槽、灵感库分区更清晰，入口更好找',
      '广场顶部新增分享引导，晒案例、讲避坑、聊吐槽，装修经验一起交流',
      '修复案例列表评论数显示异常问题，评论数不再一直是 0'
    ]
  },
  {
    version: 'V2.5.1',
    date: '2026-09-03',
    title: '功能体验再升级',
    items: [
      '进度页顶部新增开工日期入口，随时查看、一键修改开工日期',
      '未开工也能直接设定开工日期，装修记录从第一天开始',
      '知识库付费下载正式开放，单篇/全库按需选购，下载后离线随时查阅',
      '修复预算保存不生效问题，预算内容修改保存更稳定、不再丢失'
    ]
  },
  {
    version: 'V2.5',
    date: '2026-08-01',
    title: '灵感广场，全新上线',
    items: [
      '全新「灵感广场」上线，一键分享你的家，围观全国装友的真实装修案例',
      '吐槽社区回归，装修踩坑交流 + 产品建议双通道，你的每一条声音都被听见',
      '案例发布升级：支持标题、多空间选择、自定义封面，让你的分享更出彩',
      '业主说支持长文 + 换行 + emoji，装修心路记录更自由生动',
      '已发布的案例随时可编辑修改，内容越改越完善'
    ]
  },
  {
    version: 'V2.0',
    date: '2026-07-24',
    title: '知识库大升级',
    items: [
      '知识库全新改版，16 大类 125 个知识点分类速查，装修问题一搜即达',
      '知识点支持收藏，云端同步保存，换手机也不丢',
      '全量合集 PDF 一键下载，离线随时翻阅，工地没网也能查',
      '手机号一键登录，数据云端守护更安心'
    ]
  },
  {
    version: 'V1.14',
    date: '2026-07-12',
    title: '家庭共享更懂你',
    items: [
      '家庭组进度同步彻底修复，多人协作不再串台、不丢进度',
      '待办清单智能升级，自动提示下一步该准备什么',
      '各阶段材料采购清单内置，照着买不漏项',
      '灵感图支持标签分类，长按快捷操作更顺手',
      '批量上传离线数据到云端，换机无忧'
    ]
  },
  {
    version: 'V1.12',
    date: '2026-07-04',
    title: '灵感图进化',
    items: [
      '灵感图支持编辑与详情查看，装修灵感记录更完整',
      '二手房翻新新增拆旧工程阶段，拆旧验收全覆盖',
      '家电提前预留引导，三阶段联动不踩坑',
      '历史灵感图一键找回，认领不丢失'
    ]
  }
];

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
    // 顶部Tab
    activeTab: 'renovation',  // renovation=装修吐槽, product=产品吐槽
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
    // 装修吐槽帖子列表
    posts: [],
    loading: true,
    hasMore: true,
    pageSize: 10,
    page: 0,
    // 产品吐槽相关
    ptags: ptagOptions,
    currentPTag: '',
    pPosts: [],
    pLoading: true,
    pHasMore: true,
    pPage: 0,
    // 下期规划公告
    announcement: null,
    // 下期规划展开态（默认收起，点击横条展开为完整卡）
    announcementExpanded: false,
    // 近期版本更新
    versionUpdates: VERSION_UPDATES,
    // 版本更新折叠态（默认收起为单行横条，点击展开为完整卡）
    versionExpanded: false,
    // 最新版本概要（供收起态展示）
    latestVersion: '',
    latestItemCount: 0,
    // 吐槽功能开关（与 app.globalData.tucaoEnabled 同步，控制发帖 FAB 显隐）
    tucaoEnabled: true
  },

  onLoad: function() {
    // 读取吐槽功能开关：关闭时隐藏发帖 FAB（审核期间暂时隐藏，资质通过后置 true 恢复）
    var tucaoEnabled = getApp().globalData.tucaoEnabled !== false;
    this.setData({ tucaoEnabled: tucaoEnabled });
    // 计算最新版本概要（供近期更新收起态展示）
    var latest = VERSION_UPDATES[0] || {};
    this.setData({
      latestVersion: latest.version || '',
      latestItemCount: (latest.items || []).length
    });
    // 根据装修类型动态获取阶段配置（含 id，用于按 stage_id 过滤）
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(decorationType);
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
    this.loadPosts();
    this.loadAnnouncement();
  },

  onShow: function() {
    // tucao 不再是 TabBar 页（改为 navigateTo 进入），无需同步选中态
    // 检查是否有跨页传递的筛选条件（来自子阶段详情页，优先按 stage_id 匹配，缺失走 stage 名）
    var app = getApp();
    var filter = app.globalData.tucaoFilter;
    if (filter) {
      // 清空，避免下次进入重复应用
      app.globalData.tucaoFilter = null;
      var decorationType = wx.getStorageSync('decoration_type') || 'rough';
      var stageId = filter.stage_id || '';
      var stageName = filter.stage || '';
      var subStageId = filter.sub_stage_id || '';
      var subStageName = filter.subStage || '';
      // 缺失 stage_id 时通过 stage 名反查（含历史名映射）
      if (!stageId && stageName) {
        stageId = stagesData.resolveStageIdByName(stageName, decorationType) || '';
      }
      // 查找阶段索引（优先按 id，fallback 按 name）
      var stageIdx = -1;
      var subStages = [];
      for (var i = 0; i < this.data.stages.length; i++) {
        if (stageId && this.data.stages[i].id === stageId) {
          stageIdx = i;
          subStages = this.data.stages[i].subStages;
          break;
        }
        if (!stageId && stageName && this.data.stages[i].name === stageName) {
          stageIdx = i;
          subStages = this.data.stages[i].subStages;
          break;
        }
      }
      if (stageIdx >= 0) {
        // 缺失 sub_stage_name 时通过 sub_stage_id 在该阶段子阶段中反查
        if (subStageId && !subStageName) {
          for (var j = 0; j < subStages.length; j++) {
            if (subStages[j].id === subStageId) {
              subStageName = subStages[j].name;
              break;
            }
          }
        }
        // 确保切到装修吐槽Tab
        this.setData({
          activeTab: 'renovation',
          currentStageIndex: stageIdx,
          subStages: subStages,
          currentSubStage: subStageName || '',
          currentTag: '',  // 坑类型标签选全部
          posts: [],
          page: 0,
          hasMore: true
        });
        this.loadPosts();
        return;
      }
    }
    if (this.data.activeTab === 'renovation') {
      this.setData({ posts: [], page: 0, hasMore: true })
      this.loadPosts()
    } else {
      this.setData({ pPosts: [], pPage: 0, pHasMore: true })
      this.loadProductPosts()
    }
  },

  onUnload: function() {
    this._isUnloaded = true;
  },

  // 切换顶部Tab
  switchTopTab: function(e) {
    var tab = e.currentTarget.dataset.tab
    if (tab === this.data.activeTab) return
    this.setData({ activeTab: tab })
    if (tab === 'product' && this.data.pPosts.length === 0) {
      this.loadProductPosts()
    }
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
    var _ = wx.cloud.database().command

    // 构建查询条件
    var conditions = [{ status: 'normal' }]

    // 阶段筛选（双写过渡：新数据按 stage_id 匹配；旧数据按 stage 名匹配，含历史名映射兼容）
    if (that.data.currentStageIndex >= 0) {
      var selectedStage = that.data.stages[that.data.currentStageIndex];
      var stageId = selectedStage.id;
      var stageName = selectedStage.name;
      // 收集该阶段所有可能的历史名（包括当前名 + LEGACY_STAGE_NAME_TO_ID 反查）
      var stageNameVariants = [stageName];
      var legacyMap = stagesData.LEGACY_STAGE_NAME_TO_ID || {};
      Object.keys(legacyMap).forEach(function(name) {
        if (legacyMap[name] === stageId && stageNameVariants.indexOf(name) === -1) {
          stageNameVariants.push(name);
        }
      });
      // 收集该阶段下所有子阶段名（用于兼容旧数据 stage 存子阶段名的情况）
      var subStageNames = selectedStage.subStages.map(function(sub) {
        return sub.name;
      });
      // 新数据按 stage_id 匹配；旧数据按 stage 名（含历史名）或子阶段名匹配
      var orConds = [{ stage_id: stageId }];
      stageNameVariants.forEach(function(name) {
        orConds.push({ stage: name });
      });
      if (subStageNames.length > 0) {
        orConds.push({ stage: _.in(subStageNames) });
      }
      conditions.push(_.or(orConds));
    }

    // 子阶段筛选（双写：优先按 sub_stage_id，fallback 按 subStage 名兼容旧数据）
    if (that.data.currentSubStage) {
      var subName = that.data.currentSubStage;
      // 查找当前选中子阶段的 id
      var subId = '';
      if (that.data.currentStageIndex >= 0) {
        var subs = that.data.stages[that.data.currentStageIndex].subStages;
        for (var si = 0; si < subs.length; si++) {
          if (subs[si].name === subName) {
            subId = subs[si].id;
            break;
          }
        }
      }
      var subOrConds = [
        { subStage: subName },
        { stage: subName }  // 兼容旧数据：旧数据 stage 字段存的就是子阶段名
      ];
      if (subId) {
        subOrConds.unshift({ sub_stage_id: subId });
      }
      conditions.push(_.or(subOrConds));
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
      if (that._isUnloaded) return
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
          if (that._isUnloaded) return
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

    // 兼容旧数据：subStage和stage
    var subStageName = item.subStage || '';
    var stageName = item.stage || '';
    var decorationType = wx.getStorageSync('decoration_type') || 'rough';

    // 优先通过 stage_id 反查当前阶段名（保证重命名后显示最新名）
    if (item.stage_id) {
      var resolvedName = stagesData.resolveNameById(item.stage_id, decorationType);
      if (resolvedName) {
        stageName = resolvedName;
      }
    }
    // 优先通过 sub_stage_id 反查当前子阶段名
    if (item.sub_stage_id) {
      var resolvedSubName = stagesData.resolveNameById(item.sub_stage_id, decorationType);
      if (resolvedSubName) {
        subStageName = resolvedSubName;
      }
    }

    // 如果没有subStage但有stage，尝试通过subToStage映射补全（旧数据 stage 存的是子阶段名）
    if (!subStageName && stageName && subToStage[stageName]) {
      subStageName = stageName;
      stageName = subToStage[stageName];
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
    // 防御：吐槽功能关闭时禁止进入发帖页（与 FAB 显隐联动，防止绕过）
    if (getApp().globalData.tucaoEnabled === false) {
      getApp().showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区,完成后会重新开放,敬请期待后续版本~'
      );
      return;
    }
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
    if (this.data.activeTab === 'renovation') {
      if (!this.data.loading && this.data.hasMore) {
        this.loadPosts()
      }
    } else {
      if (!this.data.pLoading && this.data.pHasMore) {
        this.loadProductPosts()
      }
    }
  },

  // ===== 产品吐槽相关方法 =====

  // 展开/收起历史版本更新
  toggleVersionExpand: function() {
    this.setData({ versionExpanded: !this.data.versionExpanded });
  },

  // 展开/收起下期规划公告
  toggleAnnouncementExpand: function() {
    this.setData({ announcementExpanded: !this.data.announcementExpanded });
  },

  // 加载下期规划公告
  loadAnnouncement: function() {
    var that = this
    db.collection('announcements')
      .orderBy('updatedAt', 'desc')
      .limit(1)
      .get()
      .then(function(res) {
        if (that._isUnloaded) return
        if (res.data && res.data.length > 0) {
          that.setData({ announcement: res.data[0] })
        }
      })
      .catch(function(err) {
        // 集合不存在时静默忽略
        console.log('公告集合不存在，跳过')
      })
  },

  // 选择产品吐槽反馈类型标签
  switchPTag: function(e) {
    var key = e.currentTarget.dataset.key
    if (key === this.data.currentPTag) return
    this.setData({
      currentPTag: key,
      pPosts: [],
      pPage: 0,
      pHasMore: true
    })
    this.loadProductPosts()
  },

  // 加载产品吐槽列表
  loadProductPosts: function(callback) {
    var that = this
    that.setData({ pLoading: true })

    var conditions = [{ postStatus: 'normal' }]

    if (that.data.currentPTag) {
      conditions.push({ tag: that.data.currentPTag })
    }

    var _ = wx.cloud.database().command
    var whereClause = _.and(conditions)

    db.collection('product_tucao')
      .where(whereClause)
      .orderBy('createTime', 'desc')
      .limit(that.data.pageSize)
      .skip(that.data.pPage * that.data.pageSize)
      .get()
      .then(function(res) {
        if (that._isUnloaded) return
        var list = (res.data || []).map(function(item) {
          return that.formatProductPost(item)
        })
        var pPosts = that.data.pPage === 0 ? list : that.data.pPosts.concat(list)
        that.setData({
          pPosts: pPosts,
          pLoading: false,
          pHasMore: list.length >= that.data.pageSize,
          pPage: that.data.pPage + 1
        })
        if (callback) callback()
      })
      .catch(function(err) {
        console.error('加载产品吐槽失败:', err)
        // 集合不存在时显示空列表，不报错
        that.setData({
          pPosts: [],
          pLoading: false,
          pHasMore: false
        })
        if (callback) callback()
      })
  },

  // 格式化产品吐槽帖子
  formatProductPost: function(item) {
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

    item.timeAgo = timeAgo
    item.tagName = ptagNameMap[item.tag] || '其他'

    // 状态标签
    if (item.status === 'shipped' && item.officialReply && item.officialReply.shippedVersion) {
      item.statusText = '🚀 ' + item.officialReply.shippedVersion
      item.statusClass = 'shipped'
    } else if (item.status === 'replied') {
      item.statusText = '✓ 已回音'
      item.statusClass = 'replied'
    } else {
      item.statusText = '⏳ 待回音'
      item.statusClass = 'pending'
    }

    return item
  },

  // 产品吐槽点赞
  toggleProductLike: function(e) {
    var that = this
    var postId = e.currentTarget.dataset.id
    var openid = getApp().globalData.openid || ''
    if (!openid) return

    var post = null
    var postIndex = -1
    for (var i = 0; i < that.data.pPosts.length; i++) {
      if (that.data.pPosts[i]._id === postId) {
        post = that.data.pPosts[i]
        postIndex = i
        break
      }
    }
    if (!post) return

    var likeUsers = post.likeUsers || []
    var hasLiked = likeUsers.indexOf(openid) !== -1

    if (hasLiked) {
      var newLikeUsers = likeUsers.filter(function(id) { return id !== openid })
      db.collection('product_tucao').doc(postId).update({
        data: { likes: db.command.inc(-1), likeUsers: newLikeUsers }
      })
      var pPosts = that.data.pPosts
      pPosts[postIndex].likes = (pPosts[postIndex].likes || 1) - 1
      pPosts[postIndex].likeUsers = newLikeUsers
      that.setData({ pPosts: pPosts })
      wx.showToast({ title: '已取消', icon: 'none' })
    } else {
      likeUsers.push(openid)
      db.collection('product_tucao').doc(postId).update({
        data: { likes: db.command.inc(1), likeUsers: likeUsers }
      })
      var pPosts = that.data.pPosts
      pPosts[postIndex].likes = (pPosts[postIndex].likes || 0) + 1
      pPosts[postIndex].likeUsers = likeUsers
      that.setData({ pPosts: pPosts })
      wx.showToast({ title: '已点赞', icon: 'none' })
    }
  },

  // 跳转产品吐槽详情
  goProductDetail: function(e) {
    var id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/tucao/product-detail?id=' + id
    })
  },

  // 跳转产品吐槽发帖
  goProductPost: function() {
    // 防御：吐槽功能关闭时禁止进入发帖页（与 FAB 显隐联动，防止绕过）
    if (getApp().globalData.tucaoEnabled === false) {
      getApp().showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区,完成后会重新开放,敬请期待后续版本~'
      );
      return;
    }
    wx.navigateTo({ url: '/pages/tucao/product-post' })
  },

  // FAB按钮：根据当前Tab跳转不同发帖页
  goPostByTab: function() {
    // 防御：吐槽功能关闭时不响应点击（FAB 已通过 wx:if 隐藏，此处为双重保险）
    if (getApp().globalData.tucaoEnabled === false) {
      getApp().showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区,完成后会重新开放,敬请期待后续版本~'
      );
      return;
    }
    if (this.data.activeTab === 'renovation') {
      this.goPost()
    } else {
      this.goProductPost()
    }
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
