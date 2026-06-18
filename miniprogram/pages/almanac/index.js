var app = getApp();

Page({
  data: {
    // 节点选择
    nodes: ['开工', '水电开工', '安装开工', '竣工', '入住'],
    currentNode: '开工',
    nodeHint: '',

    // 日期选择
    selectedDate: '',
    displayDate: '',
    weekDay: '',

    // 查询结果
    hasResult: false,
    loading: false,
    result: null,

    // 近期吉日
    recentDays: [],

    // 缓存
    cacheExpire: 24 * 60 * 60 * 1000 // 缓存1天
  },

  onLoad: function () {
    this.setData({ currentNode: '开工' });
    this.initDate();
    this.updateNodeHint();
    this.loadCache();
  },

  // 初始化日期为今天
  initDate: function () {
    var today = new Date();
    var year = today.getFullYear();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var dateStr = year + '-' + this.padZero(month) + '-' + this.padZero(day);
    var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

    this.setData({
      selectedDate: dateStr,
      displayDate: year + '年' + month + '月' + day + '日',
      weekDay: weekDays[today.getDay()]
    });
  },

  padZero: function (n) {
    return n < 10 ? '0' + n : '' + n;
  },

  // 更新节点提示
  updateNodeHint: function () {
    var nodeHints = {
      '开工': '当前节点"开工"关注：动土、修造、起基',
      '水电开工': '当前节点"水电开工"关注：修造、动土、安机械',
      '安装开工': '当前节点"安装开工"关注：安床、安机械、安门',
      '竣工': '当前节点"竣工"关注：修造、安门、入宅',
      '入住': '当前节点"入住"关注：入宅、移徙、安床'
    };
    this.setData({
      nodeHint: nodeHints[this.data.currentNode] || ''
    });
  },

  // 选择节点
  onSelectNode: function (e) {
    var node = e.currentTarget.dataset.node;
    if (node === this.data.currentNode) return;

    this.setData({
      currentNode: node,
      hasResult: false,
      result: null
    });
    this.updateNodeHint();
    this.loadCache();
  },

  // 快捷日期选择
  onQuickDate: function (e) {
    var type = e.currentTarget.dataset.type;
    var target = new Date();

    if (type === 'tomorrow') {
      target.setDate(target.getDate() + 1);
    } else if (type === 'dayAfter') {
      target.setDate(target.getDate() + 2);
    }

    var year = target.getFullYear();
    var month = target.getMonth() + 1;
    var day = target.getDate();
    var dateStr = year + '-' + this.padZero(month) + '-' + this.padZero(day);
    var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

    this.setData({
      selectedDate: dateStr,
      displayDate: year + '年' + month + '月' + day + '日',
      weekDay: weekDays[target.getDay()],
      hasResult: false,
      result: null
    });
    this.loadCache();
  },

  // 日期选择器
  onDateChange: function (e) {
    var dateStr = e.detail.value;
    var parts = dateStr.split('-');
    var year = parseInt(parts[0]);
    var month = parseInt(parts[1]);
    var day = parseInt(parts[2]);
    var target = new Date(year, month - 1, day);
    var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

    this.setData({
      selectedDate: dateStr,
      displayDate: year + '年' + month + '月' + day + '日',
      weekDay: weekDays[target.getDay()],
      hasResult: false,
      result: null
    });
    this.loadCache();
  },

  // 查询
  onQuery: function () {
    var self = this;
    if (!self.data.selectedDate) {
      wx.showToast({ title: '请选择日期', icon: 'none' });
      return;
    }

    // 先检查本地缓存
    var cacheKey = 'almanac_' + self.data.selectedDate + '_' + self.data.currentNode;
    var cached = wx.getStorageSync(cacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire)) {
      self.setData({
        hasResult: true,
        result: cached.data
      });
      self.loadRecentDays();
      return;
    }

    self.setData({ loading: true });

    // 调用云函数
    app.callCloudFunction('almanac', {
      action: 'query',
      date: self.data.selectedDate,
      node: self.data.currentNode
    }).then(function (res) {
      self.setData({ loading: false });

      if (res.code === 0 && res.data) {
        // 缓存结果
        wx.setStorageSync(cacheKey, {
          data: res.data,
          timestamp: Date.now()
        });

        self.setData({
          hasResult: true,
          result: res.data
        });

        self.loadRecentDays();
      } else {
        wx.showToast({ title: res.msg || '查询失败', icon: 'none' });
      }
    }).catch(function (err) {
      console.error('吉时查询失败:', err);
      self.setData({ loading: false });
      wx.showToast({ title: '查询失败，请重试', icon: 'none' });
    });
  },

  // 加载近期吉日
  loadRecentDays: function () {
    var self = this;

    // 检查缓存
    var recentCacheKey = 'almanac_recent_' + self.data.currentNode;
    var cached = wx.getStorageSync(recentCacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire)) {
      self.setData({ recentDays: cached.data });
      return;
    }

    app.callCloudFunction('almanac', {
      action: 'recentAuspicious',
      startDate: self.data.selectedDate,
      days: 30,
      node: self.data.currentNode
    }).then(function (res) {
      if (res.code === 0 && res.data) {
        wx.setStorageSync(recentCacheKey, {
          data: res.data,
          timestamp: Date.now()
        });
        self.setData({ recentDays: res.data });
      }
    }).catch(function () {
      // 静默失败，不影响主功能
    });
  },

  // 加载缓存（自动查询）
  loadCache: function () {
    var cacheKey = 'almanac_' + this.data.selectedDate + '_' + this.data.currentNode;
    var cached = wx.getStorageSync(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.data.cacheExpire)) {
      this.setData({
        hasResult: true,
        result: cached.data
      });
      this.loadRecentDays();
    }
  }
});
