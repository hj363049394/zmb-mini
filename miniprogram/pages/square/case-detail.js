/**
 * 灵感广场 V2.0 - 案例详情页
 *
 * 功能：
 *   1. 照片轮播（1-6 张，点击放大）
 *   2. 标签行（空间/风格/装修类型/阶段）
 *   3. 数据行（花费/耗时/面积）
 *   4. 业主说（用户备注）
 *   5. 收藏 / 有用按钮（幂等，调用 square 云函数）
 *   6. 关联跳转（验收清单 / 相关吐槽）
 *
 * 设计要点：
 *   - 卸载守卫 _isUnloaded 防止异步回调污染已销毁页面
 *   - 收藏成功后立即同步更新列表页 _collectDelta（避免返回后列表数据滞后）
 *   - 匿名案例不展示发布者信息
 */

var app = getApp();

Page({
  data: {
    id: '',
    loading: true,
    caseData: null,
    currentImageIndex: 0,
    collected: false,
    useful: false,
    canEdit: false,
    // 操作中状态
    acting: false,
    // V2.5.1 案例评论
    comments: [],
    commentTotal: 0,
    commentPage: 1,
    commentHasMore: false,
    loadingComments: false,
    commentInput: '',
    replyTarget: null,       // { id, nickname } 正在回复的目标，null 表示新增评论
    commentSending: false,
    commentSort: 'latest',   // latest / hot
    commentUsefulActing: false
  },

  onLoad: function (options) {
    if (!options || !options.id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1000);
      return;
    }
    this.setData({ id: options.id });
    this.loadDetail(options.id);
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 加载案例详情
  loadDetail: function (caseId) {
    var self = this;
    var openid = app.globalData.openid;
    this.setData({ loading: true });

    var payload = { action: 'getCaseDetail', caseId: caseId };
    if (openid && openid !== 'local_dev_user') payload.openid = openid;

    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      if (res && res.code === 200 && res.data) {
        var data = res.data;
        // 格式化时间
        data.createTimeText = data.createTime ? self._formatTime(data.createTime) : '';
        // 装修类型显示名
        data.renovationTypeName = self._renovationTypeName(data.renovationType);
        // 判断是否可编辑：作者本人或管理员
        var currentOpenid = app.globalData.openid;
        var isOwner = currentOpenid && data._openid === currentOpenid;
        self.setData({
          caseData: data,
          currentImageIndex: data.coverIndex || 0,
          collected: !!data._collected,
          useful: !!data._useful,
          canEdit: !!isOwner,
          loading: false
        });
        // 加载评论列表
        self.loadComments(true);
        // V2.5.2 作者进入详情即清零未读评论（失败静默，不影响浏览）
        if (isOwner) {
          app.callCloudFunction('square', {
            action: 'markCaseCommentsRead',
            caseId: self.data.id,
            openid: currentOpenid
          }).catch(function () {});
        }
        // 管理员也可编辑（异步检查）
        if (!isOwner && currentOpenid && currentOpenid !== 'local_dev_user') {
          app.callCloudFunction('square', { action: 'checkAdmin', openid: currentOpenid }).then(function (adminRes) {
            if (self._isUnloaded) return;
            if (adminRes && adminRes.code === 200 && adminRes.data && adminRes.data.isAdmin) {
              self.setData({ canEdit: true });
            }
          }).catch(function () {});
        }
      } else {
        self.setData({ loading: false });
        wx.showToast({ title: (res && res.message) || '加载失败', icon: 'none' });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 加载失败:', err);
      self.setData({ loading: false });
      wx.showToast({ title: '网络异常', icon: 'none' });
    });
  },

  _formatTime: function (ts) {
    var d = new Date(ts);
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  },

  _renovationTypeName: function (type) {
    var map = { rough: '毛坯房', second: '二手房', partial: '局部改造', luxury: '精装房' };
    return map[type] || '';
  },

  // 切换图片
  onTapThumb: function (e) {
    var idx = e.currentTarget.dataset.index;
    this.setData({ currentImageIndex: idx });
  },

  // swiper 切换
  onSwiperChange: function (e) {
    this.setData({ currentImageIndex: e.detail.current });
  },

  // 点击主图放大预览
  onTapMainImage: function () {
    var data = this.data.caseData;
    if (!data || !data.photos || data.photos.length === 0) return;
    wx.previewImage({
      current: data.photos[this.data.currentImageIndex],
      urls: data.photos
    });
  },

  // 收藏 / 取消收藏
  onTapCollect: function () {
    var self = this;
    if (this.data.acting) return;
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var caseData = this.data.caseData;
    if (!caseData) return;
    this.setData({ acting: true });

    var action = this.data.collected ? 'uncollectCase' : 'collectCase';
    var payload = { action: action, caseId: this.data.id, openid: openid };

    // 收藏时需要带 caseSnapshot（让 collectCase 写入 inspirations 集合）
    if (action === 'collectCase') {
      payload.caseSnapshot = {
        photos: caseData.photos || [],
        photos_thumb: caseData.photos_thumb || caseData.photos || [],
        userNote: caseData.userNote || '',
        stageId: caseData.stageId || '',
        subStageId: caseData.subStageId || '',
        stageNameSnapshot: caseData.stageNameSnapshot || '',
        subStageNameSnapshot: caseData.subStageNameSnapshot || '',
        renovationType: caseData.renovationType || '',
        space: caseData.space || '',
        style: caseData.style || ''
      };
    }

    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ acting: false });
      if (res && res.code === 200) {
        var newCollected = action === 'collectCase';
        self.setData({
          collected: newCollected,
          'caseData.collectCount': Math.max(0, (caseData.collectCount || 0) + (newCollected ? 1 : -1))
        });
        if (newCollected) {
          wx.showModal({
            title: '收藏成功',
            content: '已加入「我的灵感」，装修时可展示给工长参考',
            confirmText: '去查看',
            cancelText: '继续浏览',
            success: function (modalRes) {
              if (modalRes.confirm) {
                // 通过 globalData 传递待切换 Tab，square 页 onShow 时读取
                app.globalData.pendingSquareTab = 'mine';
                wx.switchTab({ url: '/pages/square/index' });
              }
            }
          });
        } else {
          wx.showToast({ title: '已取消收藏', icon: 'none' });
        }
      } else {
        wx.showToast({ title: (res && res.message) || '操作失败', icon: 'none' });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 收藏失败:', err);
      self.setData({ acting: false });
      wx.showToast({ title: '网络异常', icon: 'none' });
    });
  },

  // 有用标记
  onTapUseful: function () {
    var self = this;
    if (this.data.acting) return;
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var caseData = this.data.caseData;
    if (!caseData) return;
    this.setData({ acting: true });

    var usefulAction = this.data.useful ? 'unuseful' : 'useful';
    var payload = {
      action: 'markCaseUseful',
      caseId: this.data.id,
      openid: openid,
      usefulAction: usefulAction
    };

    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ acting: false });
      if (res && res.code === 200) {
        var newUseful = usefulAction === 'useful';
        self.setData({
          useful: newUseful,
          'caseData.usefulCount': Math.max(0, (caseData.usefulCount || 0) + (newUseful ? 1 : -1))
        });
      } else {
        wx.showToast({ title: (res && res.message) || '操作失败', icon: 'none' });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 有用标记失败:', err);
      self.setData({ acting: false });
      wx.showToast({ title: '网络异常', icon: 'none' });
    });
  },

  // 关联跳转：查看该阶段验收清单
  onTapViewChecklist: function () {
    var data = this.data.caseData;
    if (!data || !data.stageId) {
      wx.showToast({ title: '该案例未关联验收阶段', icon: 'none' });
      return;
    }
    // 通过 globalData 传递 trade，让验收页自动定位
    var stageName = data.stageNameSnapshot || '';
    app.globalData.targetChecklistTrade = stageName;
    wx.switchTab({ url: '/pages/checklist/checklist' });
  },

  // 关联跳转：该阶段相关吐槽
  onTapViewTucao: function () {
    var data = this.data.caseData;
    var stageId = data && data.stageId;
    var stageName = data && data.stageNameSnapshot;
    app.globalData.tucaoFilter = {
      stage_id: stageId || '',
      stage: stageName || '',
      sub_stage_id: (data && data.subStageId) || '',
      subStage: (data && data.subStageNameSnapshot) || ''
    };
    wx.navigateTo({ url: '/pages/tucao/index' });
  },

  // 跳转编辑页
  onTapEdit: function () {
    wx.navigateTo({
      url: '/pages/square/case-publish?id=' + this.data.id
    });
  },

  // 删除案例（软删除）：仅作者本人或管理员可删
  onDeleteCase: function () {
    var self = this;
    if (!this.data.canEdit) {
      wx.showToast({ title: '无权删除', icon: 'none' });
      return;
    }
    if (this.data.acting) return;

    wx.showModal({
      title: '删除案例',
      content: '删除后不可恢复，评论和收藏将一并清理，确认删除？',
      confirmColor: '#dc2626',
      confirmText: '删除',
      success: function (res) {
        if (!res.confirm) return;
        self._doDelete();
      }
    });
  },

  _doDelete: function () {
    var self = this;
    this.setData({ acting: true });
    wx.showLoading({ title: '删除中...', mask: true });

    var openid = app.globalData.openid;
    var payload = { action: 'deleteCase', caseId: this.data.id };
    if (openid && openid !== 'local_dev_user') payload.openid = openid;

    app.callCloudFunction('square', payload).then(function (res) {
      wx.hideLoading();
      self.setData({ acting: false });
      if (res && res.code === 200) {
        wx.showToast({ title: '已删除', icon: 'success' });
        setTimeout(function () {
          wx.navigateBack();
        }, 800);
      } else {
        wx.showToast({ title: (res && res.message) || '删除失败', icon: 'none' });
      }
    }).catch(function (err) {
      wx.hideLoading();
      self.setData({ acting: false });
      console.error('[case-detail] 删除失败:', err);
      wx.showToast({ title: '删除失败', icon: 'none' });
    });
  },

  noop: function () {},

  // ========== V2.5.1 案例评论 ==========

  // 评论时间格式化（今天/昨天/日期）
  _formatCommentTime: function (ts) {
    if (!ts) return '';
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var d = new Date(ts);
    var now = new Date();
    var ymd = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    var todayYmd = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (ymd === todayYmd) return '今天 ' + hm;
    var yest = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    var yestYmd = yest.getFullYear() + '-' + pad(yest.getMonth() + 1) + '-' + pad(yest.getDate());
    if (ymd === yestYmd) return '昨天 ' + hm;
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
  },

  _decorateComments: function (list) {
    var self = this;
    list.forEach(function (item) {
      item.createTimeText = self._formatCommentTime(item.createTime);
      item.replies = item.replies || [];
      item.repliesExpanded = false;
      item.repliesPreview = item.replies.slice(0, 3);
      item.replies.forEach(function (r) {
        r.createTimeText = self._formatCommentTime(r.createTime);
      });
    });
    return list;
  },

  // 加载评论（reset=true 重载第一页，否则加载更多）
  loadComments: function (reset) {
    var self = this;
    if (!this.data.id) return;
    if (this.data.loadingComments) return;
    var page = reset ? 1 : this.data.commentPage + 1;
    this.setData({ loadingComments: true });

    var payload = {
      action: 'getCaseComments',
      caseId: this.data.id,
      pageNum: page,
      pageSize: 10,
      sort: this.data.commentSort
    };
    var openid = app.globalData.openid;
    if (openid && openid !== 'local_dev_user') payload.openid = openid;

    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ loadingComments: false });
      if (res && res.code === 200 && res.data) {
        var d = res.data;
        var newList = self._decorateComments(d.list || []);
        var merged = reset ? newList : self.data.comments.concat(newList);
        self.setData({
          comments: merged,
          commentTotal: d.total || 0,
          commentPage: page,
          commentHasMore: !!d.hasMore
        });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 加载评论失败:', err);
      self.setData({ loadingComments: false });
    });
  },

  // 排序切换（最新 / 最热）
  onTapCommentSort: function (e) {
    var sort = e.currentTarget.dataset.sort;
    if (sort === this.data.commentSort) return;
    this.setData({ commentSort: sort, commentPage: 1 });
    this.loadComments(true);
  },

  onCommentInput: function (e) {
    this.setData({ commentInput: e.detail.value });
  },

  // 点击"回复"：进入回复态
  onTapReply: function (e) {
    var self = this;
    if (!this._requireLogin()) return;
    var id = e.currentTarget.dataset.id;
    var nickname = e.currentTarget.dataset.nickname || '';
    this.setData({ replyTarget: { id: id, nickname: nickname } });
    setTimeout(function () {
      self.setData({ focusCommentInput: true });
    }, 50);
  },

  onCancelReply: function () {
    this.setData({ replyTarget: null, focusCommentInput: false });
  },

  // 提交评论 / 回复
  submitComment: function () {
    var self = this;
    if (this.data.commentSending) return;
    if (!this._requireLogin()) return;
    var content = (this.data.commentInput || '').trim();
    if (!content) {
      wx.showToast({ title: '评论内容不能为空', icon: 'none' });
      return;
    }
    var replyTarget = this.data.replyTarget;
    this.setData({ commentSending: true });

    var payload = {
      action: 'addComment',
      caseId: this.data.id,
      content: content,
      parentId: replyTarget ? replyTarget.id : '',
      replyToNickname: replyTarget ? replyTarget.nickname : '',
      openid: app.globalData.openid
    };

    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ commentSending: false });
      if (res && res.code === 200) {
        // 新评论置顶刷新（最新排序）
        self.setData({
          commentInput: '',
          replyTarget: null,
          focusCommentInput: false,
          commentSort: 'latest'
        });
        wx.showToast({ title: '评论成功', icon: 'success' });
        self.loadComments(true);
        // 更新评论计数
        var caseData = self.data.caseData;
        if (caseData) {
          self.setData({ 'caseData.commentCount': (caseData.commentCount || 0) + 1 });
        }
      } else {
        var msg = (res && res.message) || '评论失败';
        if (msg.indexOf('昵称') > -1 || msg.indexOf('身份') > -1) {
          wx.showModal({
            title: '需要设置身份',
            content: '评论需要先设置昵称和头像',
            confirmText: '去设置',
            success: function (m) {
              if (m.confirm) wx.switchTab({ url: '/pages/mine/index' });
            }
          });
        } else {
          wx.showToast({ title: msg, icon: 'none', duration: 2500 });
        }
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 提交评论失败:', err);
      self.setData({ commentSending: false });
      wx.showToast({ title: '网络异常', icon: 'none' });
    });
  },

  // 评论点赞 / 取消
  onTapCommentUseful: function (e) {
    var self = this;
    if (this.data.commentUsefulActing) return;
    if (!this._requireLogin()) return;
    var id = e.currentTarget.dataset.id;
    var isReply = e.currentTarget.dataset.reply === '1';
    var current = this._findComment(id, isReply);
    if (!current) return;
    var wasLiked = !!current._liked;
    var targetAction = wasLiked ? 'unuseful' : 'useful';
    this.setData({ commentUsefulActing: true });

    var payload = {
      action: 'markCommentUseful',
      commentId: id,
      usefulAction: targetAction,
      openid: app.globalData.openid
    };
    app.callCloudFunction('square', payload).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ commentUsefulActing: false });
      if (res && res.code === 200) {
        // 乐观更新本地点赞状态
        self._patchComment(id, isReply, function (item) {
          item._liked = targetAction === 'useful';
          item.likeCount = Math.max(0, (item.likeCount || 0) + (targetAction === 'useful' ? 1 : -1));
        });
      } else {
        wx.showToast({ title: (res && res.message) || '操作失败', icon: 'none' });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[case-detail] 评论点赞失败:', err);
      self.setData({ commentUsefulActing: false });
      wx.showToast({ title: '网络异常', icon: 'none' });
    });
  },

  // 展开 / 收起全部回复
  onToggleReplies: function (e) {
    var id = e.currentTarget.dataset.id;
    this._patchComment(id, false, function (item) {
      item.repliesExpanded = !item.repliesExpanded;
    });
  },

  // 删除评论（本人 / 管理员）
  deleteComment: function (e) {
    var self = this;
    var id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除评论',
      content: '确定删除这条评论吗？',
      confirmText: '删除',
      confirmColor: '#C2410C',
      success: function (m) {
        if (!m.confirm) return;
        app.callCloudFunction('square', {
          action: 'deleteComment',
          commentId: id,
          openid: app.globalData.openid
        }).then(function (res) {
          if (self._isUnloaded) return;
          if (res && res.code === 200) {
            wx.showToast({ title: '已删除', icon: 'none' });
            self.loadComments(true);
            var caseData = self.data.caseData;
            if (caseData) {
              var removed = (res.data && res.data.removed) || 1;
              self.setData({ 'caseData.commentCount': Math.max(0, (caseData.commentCount || 0) - removed) });
            }
          } else {
            wx.showToast({ title: (res && res.message) || '删除失败', icon: 'none' });
          }
        }).catch(function (err) {
          if (self._isUnloaded) return;
          console.error('[case-detail] 删除评论失败:', err);
          wx.showToast({ title: '网络异常', icon: 'none' });
        });
      }
    });
  },

  // 底部操作栏"评论"按钮：聚焦输入
  goCommentInput: function () {
    var self = this;
    if (!this._requireLogin()) return;
    this.setData({ focusCommentInput: false });
    setTimeout(function () {
      self.setData({ focusCommentInput: true });
    }, 50);
  },

  _requireLogin: function () {
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return false;
    }
    return true;
  },

  _findComment: function (id, isReply) {
    var comments = this.data.comments;
    for (var i = 0; i < comments.length; i++) {
      if (comments[i]._id === id) return comments[i];
      if (isReply) {
        var replies = comments[i].replies || [];
        for (var j = 0; j < replies.length; j++) {
          if (replies[j]._id === id) return replies[j];
        }
      }
    }
    return null;
  },

  _patchComment: function (id, isReply, fn) {
    var comments = this.data.comments.map(function (c) {
      if (c._id === id) {
        fn(c);
        return c;
      }
      if (isReply) {
        c.replies = (c.replies || []).map(function (r) {
          if (r._id === id) fn(r);
          return r;
        });
      }
      return c;
    });
    this.setData({ comments: comments });
  },

  onShareAppMessage: function () {
    var data = this.data.caseData || {};
    var title = data.space ? data.space + '·' + (data.style || '') + ' - 装明白案例' : '装明白广场';
    return {
      title: title,
      path: '/pages/square/case-detail?id=' + this.data.id
    };
  },

  onShareTimeline: function () {
    return { title: '装明白广场 · 看真实装修案例', query: 'id=' + this.data.id };
  }
});
