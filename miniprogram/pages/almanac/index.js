var app = getApp();

Page({
  data: {
    // 节点选择
    nodes: ['开工', '水电开工', '安装开工', '竣工', '入住'],
    currentNode: '开工',
    nodeHint: '',

    // 近期吉日（主视图）
    recentDays: [],
    recentLoading: false,

    // 日期详情（点击吉日或手动查询后展示）
    hasResult: false,
    loading: false,
    result: null,
    resultDate: '',

    // 手动查询
    selectedDate: '',
    showManualQuery: false,

    // 缓存
    cacheExpire: 24 * 60 * 60 * 1000
  },

  onLoad: function () {
    this.setData({ currentNode: '开工' });
    this.initDate();
    this.updateNodeHint();
    this.loadRecentDays();
  },

  initDate: function () {
    var today = new Date();
    var year = today.getFullYear();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    this.setData({
      selectedDate: year + '-' + this.padZero(month) + '-' + this.padZero(day)
    });
  },

  padZero: function (n) {
    return n < 10 ? '0' + n : '' + n;
  },

  updateNodeHint: function () {
    var nodeHints = {
      '开工': '当前节点"开工"关注：动土、修造、起基',
      '水电开工': '当前节点"水电开工"关注：修造、动土、安机械',
      '安装开工': '当前节点"安装开工"关注：安床、安机械、安门',
      '竣工': '当前节点"竣工"关注：修造、安门、入宅',
      '入住': '当前节点"入住"关注：入宅、移徙、安床'
    };
    this.setData({ nodeHint: nodeHints[this.data.currentNode] || '' });
  },

  // 选择节点 → 重新加载吉日列表
  onSelectNode: function (e) {
    var node = e.currentTarget.dataset.node;
    if (node === this.data.currentNode) return;

    this.setData({
      currentNode: node,
      hasResult: false,
      result: null,
      recentDays: []
    });
    this.updateNodeHint();
    this.loadRecentDays();
  },

  // 点击吉日条目 → 查看详情
  onTapDay: function (e) {
    var dateStr = e.currentTarget.dataset.date;
    if (!dateStr) return;
    this.queryDay(dateStr);
  },

  // 查询某天详情
  queryDay: function (dateStr) {
    var self = this;
    var node = self.data.currentNode;

    // 先检查缓存
    var cacheKey = 'almanac_' + dateStr + '_' + node;
    var cached = wx.getStorageSync(cacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire)) {
      self.setData({
        hasResult: true,
        result: cached.data,
        resultDate: dateStr
      });
      return;
    }

    self.setData({ loading: true });

    app.callCloudFunction('almanac', {
      action: 'query',
      date: dateStr,
      node: node
    }).then(function (res) {
      self.setData({ loading: false });
      if (res.code === 0 && res.data) {
        wx.setStorageSync(cacheKey, { data: res.data, timestamp: Date.now() });
        self.setData({
          hasResult: true,
          result: res.data,
          resultDate: dateStr
        });
      } else {
        wx.showToast({ title: res.msg || '查询失败', icon: 'none' });
      }
    }).catch(function () {
      self.setData({ loading: false });
      wx.showToast({ title: '查询失败，请重试', icon: 'none' });
    });
  },

  // 加载近期吉日（主视图）
  loadRecentDays: function () {
    var self = this;
    var node = self.data.currentNode;

    // 检查缓存
    var recentCacheKey = 'almanac_recent_' + node;
    var cached = wx.getStorageSync(recentCacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire)) {
      self.setData({ recentDays: cached.data, recentLoading: false });
      return;
    }

    self.setData({ recentLoading: true });

    app.callCloudFunction('almanac', {
      action: 'recentAuspicious',
      startDate: '',
      days: 30,
      node: node
    }).then(function (res) {
      self.setData({ recentLoading: false });
      if (res.code === 0 && res.data) {
        wx.setStorageSync(recentCacheKey, { data: res.data, timestamp: Date.now() });
        self.setData({ recentDays: res.data });
      }
    }).catch(function () {
      self.setData({ recentLoading: false });
    });
  },

  // 展开/收起手动查询
  onToggleManual: function () {
    this.setData({ showManualQuery: !this.data.showManualQuery });
  },

  // 手动日期选择
  onDateChange: function (e) {
    this.setData({ selectedDate: e.detail.value });
  },

  // 手动查询
  onManualQuery: function () {
    if (!this.data.selectedDate) {
      wx.showToast({ title: '请选择日期', icon: 'none' });
      return;
    }
    this.queryDay(this.data.selectedDate);
  },

  // 收起详情
  onCloseDetail: function () {
    this.setData({ hasResult: false, result: null });
  }
});
