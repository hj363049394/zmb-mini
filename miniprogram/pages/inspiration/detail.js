var stagesData = require('../../data/stages.js');

Page({
  data: {
    id: '',
    loading: true,
    record: null,
    currentImageIndex: 0,
    // 删除二次确认抽屉
    deleteConfirmVisible: false
  },

  onLoad: function(options) {
    if (!options || !options.id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      setTimeout(function() { wx.navigateBack(); }, 1000);
      return;
    }
    this.setData({ id: options.id });
    this.loadRecord(options.id);
  },

  onShow: function() {
    // 编辑返回后刷新数据
    if (this.data.id && !this.data.loading) {
      this.loadRecord(this.data.id, true);
    }
  },

  onUnload: function() {
    this._isUnloaded = true;
  },

  // 加载记录：优先本地 storage 查找，缺失走云函数 detail action
  loadRecord: function(id, silent) {
    var self = this;
    if (!silent) this.setData({ loading: true });

    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
    var list = [];
    if (saved) {
      try { list = JSON.parse(saved); } catch (e) { list = []; }
    }

    var record = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i]._id === id || list[i].id === id) {
        record = list[i];
        break;
      }
    }

    if (record) {
      this.fillRecord(record);
      if (!silent) this.setData({ loading: false });
      return;
    }

    // 本地未找到，从云端加载
    var app = getApp();
    if (app.globalData.openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('inspiration', {
        action: 'detail',
        id: id,
        openid: app.globalData.openid
      }).then(function(res) {
        if (self._isUnloaded) return;
        if (res.code === 200 && res.data) {
          self.fillRecord(res.data);
        } else {
          wx.showToast({ title: '记录不存在', icon: 'none' });
          setTimeout(function() { wx.navigateBack(); }, 1000);
        }
        if (!silent) self.setData({ loading: false });
      }).catch(function(err) {
        if (self._isUnloaded) return;
        console.error('加载灵感图详情失败:', err);
        wx.showToast({ title: '加载失败', icon: 'none' });
        if (!silent) self.setData({ loading: false });
      });
    } else {
      if (!silent) this.setData({ loading: false });
      wx.showToast({ title: '记录不存在', icon: 'none' });
    }
  },

  // 规范化记录显示：阶段名通过 sub_stage_id 反查当前名
  fillRecord: function(record) {
    if (!record) return;
    var stageName = record.stageName || '';
    var subId = record.sub_stage_id || record.stage || '';
    if (subId) {
      var currentName = stagesData.resolveNameById(subId);
      if (currentName) stageName = currentName;
    }
    record.stageName = stageName;
    record.images = record.images || [];
    record.tags = Array.isArray(record.tags) ? record.tags : [];
    // 格式化时间（兜底链：createTime → updateTime → created_at → 未知时间）
    // 修复：历史/孤儿灵感图可能缺失 createTime，显示为空
    var createTime = record.createTime || record.updateTime || record.created_at;
    record.createTimeText = createTime ? this.formatTime(createTime) : '未知时间';
    var updateTime = record.updateTime || record.createTime || record.created_at;
    record.updateTimeText = updateTime ? this.formatTime(updateTime) : '未知时间';
    this.setData({
      record: record,
      currentImageIndex: 0
    });
  },

  // 格式化时间戳为 YYYY-MM-DD HH:mm
  formatTime: function(ts) {
    var d = new Date(ts);
    var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  },

  // 切换缩略图
  onTapThumb: function(e) {
    var idx = e.currentTarget.dataset.index;
    this.setData({ currentImageIndex: idx });
  },

  // 点击主图放大
  onTapMainImage: function() {
    var record = this.data.record;
    if (!record || !record.images || record.images.length === 0) return;
    wx.previewImage({
      current: record.images[this.data.currentImageIndex],
      urls: record.images
    });
  },

  // 点击编辑
  onTapEdit: function() {
    var id = this.data.id;
    wx.navigateTo({ url: '/pages/inspiration/add?id=' + id });
  },

  // V2.0 L-01：发到案例（跳转案例发布表单，自动带出图片和阶段信息）
  // 字段语义对齐 case-publish._applySceneParams 与 progress/detail.goToPublishCase：
  //   stageId      ← record.stage_id       （父阶段 ID）
  //   subStageId   ← record.sub_stage_id   （子阶段 ID）
  //   stageName    ← 反查 stage_id 得到父阶段名
  //   subStageName ← record.stageName      （子阶段名，fillRecord 已通过 sub_stage_id 反查规范化）
  onTapPublishToCase: function() {
    var record = this.data.record;
    if (!record) return;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    // 收集场景化参数
    var params = ['from=inspiration'];
    if (record.images && record.images.length > 0) {
      params.push('images=' + encodeURIComponent(JSON.stringify(record.images)));
    }
    // 父阶段 ID + 名称
    if (record.stage_id) {
      params.push('stageId=' + encodeURIComponent(record.stage_id));
      var parentName = stagesData.resolveNameById(record.stage_id);
      if (parentName) {
        params.push('stageName=' + encodeURIComponent(parentName));
      }
    }
    // 子阶段 ID + 名称
    if (record.sub_stage_id) {
      params.push('subStageId=' + encodeURIComponent(record.sub_stage_id));
    }
    if (record.stageName) {
      params.push('subStageName=' + encodeURIComponent(record.stageName));
    }
    if (record.note) {
      params.push('note=' + encodeURIComponent(record.note));
    }
    var renovationType = wx.getStorageSync('decoration_type') || 'rough';
    params.push('renovationType=' + encodeURIComponent(renovationType));
    wx.navigateTo({ url: '/pages/square/case-publish?' + params.join('&') });
  },

  // 点击删除：唤起二次确认抽屉
  onTapDelete: function() {
    this.setData({ deleteConfirmVisible: true });
  },

  // 阻止抽屉滚动穿透
  noop: function() {},

  // 关闭抽屉
  closeDeleteConfirm: function() {
    this.setData({ deleteConfirmVisible: false });
  },

  // 确认删除
  confirmDelete: function() {
    var that = this;
    var id = this.data.id;
    var record = this.data.record;
    this.setData({ deleteConfirmVisible: false });

    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var app = getApp();
    var openid = app.globalData.openid;
    var isCloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;

    // 找到云端 _id（如果有）
    var cloudId = (record && record._id) ? record._id : id;

    // 1. 本地立即更新（乐观删除）
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
    var list = [];
    if (saved) {
      try { list = JSON.parse(saved); } catch (e) { list = []; }
    }
    var newList = list.filter(function(item) {
      return item._id !== id && item.id !== id;
    });
    wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(newList));

    wx.showToast({ title: '已删除', icon: 'success' });
    setTimeout(function() {
      if (that._isUnloaded) return;
      wx.navigateBack();
    }, 600);

    // 2. 云端删除
    if (isCloudUser) {
      app.callCloudFunction('inspiration', {
        action: 'delete',
        id: cloudId
      }).then(function(r) {
        if (!r || r.code !== 200) {
          console.log('云端删除失败', r);
        }
      }).catch(function(err) {
        console.log('云端删除失败', err);
      });
    } else {
      getApp().pushAllToCloud();
    }
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      path: '/pages/inspiration/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      query: ''
    };
  }
});
