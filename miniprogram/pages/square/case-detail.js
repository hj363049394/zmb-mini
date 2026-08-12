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
    acting: false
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

  noop: function () {},

  onShareAppMessage: function () {
    var data = this.data.caseData || {};
    var title = data.space ? data.space + '·' + (data.style || '') + ' - 装明白案例' : '装明白灵感广场';
    return {
      title: title,
      path: '/pages/square/case-detail?id=' + this.data.id
    };
  },

  onShareTimeline: function () {
    return { title: '装明白灵感广场 · 看真实装修案例', query: 'id=' + this.data.id };
  }
});
