var app = getApp();

Page({
  data: {
    categories: ['功能建议', '问题反馈', '体验问题', '其他'],
    currentCategory: '功能建议',
    content: '',
    submitting: false,
    // 历史反馈
    showHistory: false,
    feedbackList: [],
    loadingHistory: false
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  onSelectCategory: function (e) {
    this.setData({ currentCategory: e.currentTarget.dataset.cat });
  },

  onInputContent: function (e) {
    this.setData({ content: e.detail.value });
  },

  onSubmit: function () {
    var self = this;
    var content = self.data.content.trim();
    if (!content) {
      wx.showToast({ title: '请输入反馈内容', icon: 'none' });
      return;
    }
    if (content.length > 500) {
      wx.showToast({ title: '内容不能超过500字', icon: 'none' });
      return;
    }

    self.setData({ submitting: true });

    app.callCloudFunction('feedback', {
      action: 'submit',
      content: content,
      category: self.data.currentCategory
    }).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ submitting: false });
      if (res.code === 0) {
        wx.showToast({ title: '感谢您的反馈！', icon: 'success' });
        self.setData({ content: '' });
        // 刷新历史
        if (self.data.showHistory) {
          self.loadHistory();
        }
      } else {
        wx.showToast({ title: res.msg || '提交失败', icon: 'none' });
      }
    }).catch(function () {
      if (self._isUnloaded) return;
      self.setData({ submitting: false });
      wx.showToast({ title: '提交失败，请重试', icon: 'none' });
    });
  },

  onToggleHistory: function () {
    var show = !this.data.showHistory;
    this.setData({ showHistory: show });
    if (show) {
      this.loadHistory();
    }
  },

  loadHistory: function () {
    var self = this;
    self.setData({ loadingHistory: true });

    app.callCloudFunction('feedback', {
      action: 'getList',
      page: 1,
      pageSize: 20
    }).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ loadingHistory: false });
      if (res.code === 0 && res.data) {
        var list = res.data.list || [];
        list.forEach(function (item) {
          item.timeStr = self.formatTime(item.createdAt);
          item.statusText = item.status === 'replied' ? '已回复' : '待处理';
        });
        self.setData({ feedbackList: list });
      }
    }).catch(function () {
      if (self._isUnloaded) return;
      self.setData({ loadingHistory: false });
    });
  },

  formatTime: function (date) {
    if (!date) return '';
    var d = new Date(date);
    var month = d.getMonth() + 1;
    var day = d.getDate();
    var hour = d.getHours();
    var min = d.getMinutes();
    return month + '月' + day + '日 ' + (hour < 10 ? '0' : '') + hour + ':' + (min < 10 ? '0' : '') + min;
  },

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '「装明白」—— 装修避坑管家，一起装个家',
      path: '/pages/mine/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」—— 装修避坑管家，一起装个家',
      query: ''
    };
  }
});
