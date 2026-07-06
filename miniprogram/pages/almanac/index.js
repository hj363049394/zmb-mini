var app = getApp();

Page({
  data: {
    // 节点选择
    nodes: ['开工', '水电开工', '安装开工', '竣工', '入住'],
    currentNode: '开工',
    nodeHint: '',

    // 家庭成员（生肖冲煞）
    familyMembers: [],
    showAddMember: false,
    memberRoles: ['户主', '配偶', '父亲', '母亲', '子女', '其他'],
    singleRoles: ['户主', '配偶', '父亲', '母亲'], // 只能添加一个的角色
    selectedRole: '户主',
    zodiacs: ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'],
    selectedZodiac: '鼠',
    selectedZodiacIndex: 0,

    // 近期吉日（主视图）
    recentDays: [],
    recentLoading: false,

    // 月份选择
    monthList: [],
    selectedMonth: '',
    selectedMonthIndex: 0,
    selectedMonthLabel: '',
    viewMode: 'recent', // 'recent' 近30天, 'month' 按月查看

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
    this.loadFamilyMembers();
    this.initMonthList();
    this.loadRecentDays();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 初始化月份列表（当前月及未来5个月）
  initMonthList: function () {
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    var monthList = [];
    
    for (var i = 0; i < 6; i++) {
      var m = month + i;
      var y = year + Math.floor(m / 12);
      var mm = m % 12;
      monthList.push({
        value: y + '-' + (mm + 1),
        label: y + '年' + (mm + 1) + '月'
      });
    }
    
    this.setData({ 
      monthList: monthList,
      selectedMonth: monthList[0].value,
      selectedMonthIndex: 0,
      selectedMonthLabel: monthList[0].label
    });
  },

  // 切换视图模式
  onViewModeChange: function (e) {
    var mode = e.currentTarget.dataset.mode;
    this.setData({ 
      viewMode: mode,
      recentDays: [],
      recentLoading: false
    });
    this.loadRecentDays();
  },

  // 选择月份
  onMonthChange: function (e) {
    var index = parseInt(e.detail.value);
    var monthItem = this.data.monthList[index];
    this.setData({ 
      selectedMonth: monthItem.value,
      selectedMonthIndex: index,
      selectedMonthLabel: monthItem.label,
      recentDays: []
    });
    this.loadRecentDays();
  },

  // 加载家庭成员
  loadFamilyMembers: function () {
    var members = wx.getStorageSync('almanac_family_members');
    if (members && Array.isArray(members)) {
      this.setData({ familyMembers: members });
    }
  },

  // 保存家庭成员
  saveFamilyMembers: function () {
    wx.setStorageSync('almanac_family_members', this.data.familyMembers);
    // 家庭成员已写入本地，同步到云端
    getApp().pushAllToCloud();
  },

  // 显示添加成员弹窗
  onShowAddMember: function () {
    this.setData({
      showAddMember: true,
      selectedRole: '户主',
      selectedZodiac: '鼠',
      selectedZodiacIndex: 0
    });
  },

  // 隐藏添加成员弹窗
  onHideAddMember: function () {
    this.setData({ showAddMember: false });
  },

  // 选择角色
  onSelectRole: function (e) {
    this.setData({ selectedRole: e.currentTarget.dataset.role });
  },

  // 选择生肖
  onSelectZodiac: function (e) {
    var index = e.currentTarget.dataset.index;
    this.setData({
      selectedZodiacIndex: index,
      selectedZodiac: this.data.zodiacs[index]
    });
  },

  // 确认添加成员
  onConfirmAddMember: function () {
    var members = this.data.familyMembers.slice();
    
    // 检查是否超过10人
    if (members.length >= 10) {
      wx.showToast({ title: '最多添加10位成员', icon: 'none' });
      return;
    }

    // 检查是否已存在相同角色（仅对 singleRoles 中的角色进行唯一性检查）
    var selectedRole = this.data.selectedRole;
    var isSingleRole = this.data.singleRoles.indexOf(selectedRole) >= 0;

    if (isSingleRole) {
      var exists = members.some(function (m) {
        return m.role === selectedRole;
      });

      if (exists) {
        wx.showToast({ title: '该角色已存在', icon: 'none' });
        return;
      }
    }

    // 为可重复的角色添加序号
    var displayName = selectedRole;
    if (!isSingleRole) {
      var sameRoleCount = members.filter(function (m) {
        return m.role === selectedRole;
      }).length;
      if (sameRoleCount > 0) {
        displayName = selectedRole + (sameRoleCount + 1);
      }
    }

    // 添加新成员
    members.push({
      id: 'm' + Date.now(),
      role: selectedRole,
      displayName: displayName,
      zodiac: this.data.selectedZodiac,
      zodiacIndex: this.data.selectedZodiacIndex
    });

    this.setData({
      familyMembers: members,
      showAddMember: false
    });

    this.saveFamilyMembers();
    
    // 清除吉日列表缓存，因为冲煞信息需要根据家庭成员重新计算
    var node = this.data.currentNode;
    wx.removeStorageSync('almanac_recent_' + node);
    var selectedMonth = this.data.selectedMonth;
    if (selectedMonth) {
      wx.removeStorageSync('almanac_month_' + selectedMonth + '_' + node);
    }
    
    this.loadRecentDays(); // 重新加载吉日列表以更新冲煞信息

    wx.showToast({ title: '添加成功', icon: 'success' });
  },

  // 删除成员
  onRemoveMember: function (e) {
    var id = e.currentTarget.dataset.id;
    var members = this.data.familyMembers.filter(function (m) {
      return m.id !== id;
    });

    // 重新计算 displayName（处理删除后的序号）
    var roleCount = {};
    members.forEach(function (m) {
      var role = m.role;
      var isSingleRole = this.data.singleRoles.indexOf(role) >= 0;
      
      if (isSingleRole) {
        m.displayName = role;
      } else {
        roleCount[role] = (roleCount[role] || 0) + 1;
        m.displayName = roleCount[role] > 1 ? role + roleCount[role] : role;
      }
    }.bind(this));

    this.setData({ familyMembers: members });
    this.saveFamilyMembers();
    
    // 清除吉日列表缓存，因为冲煞信息需要根据家庭成员重新计算
    var node = this.data.currentNode;
    wx.removeStorageSync('almanac_recent_' + node);
    var selectedMonth = this.data.selectedMonth;
    if (selectedMonth) {
      wx.removeStorageSync('almanac_month_' + selectedMonth + '_' + node);
    }
    
    this.loadRecentDays(); // 重新加载吉日列表

    wx.showToast({ title: '已删除', icon: 'success' });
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
    console.log('[吉时查询] 点击吉日，dateStr:', dateStr, 'dataset:', e.currentTarget.dataset);
    
    if (!dateStr) {
      console.error('[吉时查询] dateStr 为空，无法查询');
      wx.showToast({ title: '日期数据异常，请下拉刷新重试', icon: 'none', duration: 2000 });
      // 清除旧缓存并重新加载
      var recentCacheKey = 'almanac_recent_' + this.data.currentNode;
      wx.removeStorageSync(recentCacheKey);
      this.loadRecentDays();
      return;
    }
    
    console.log('[吉时查询] 开始查询日期详情:', dateStr);
    this.queryDay(dateStr);
  },

  // 查询某天详情
  queryDay: function (dateStr) {
    var self = this;
    var node = self.data.currentNode;
    var familyMembers = self.data.familyMembers;

    console.log('[吉时查询] queryDay 开始，dateStr:', dateStr, 'node:', node);

    // 先检查缓存
    var cacheKey = 'almanac_' + dateStr + '_' + node;
    var cached = wx.getStorageSync(cacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire)) {
      console.log('[吉时查询] 使用缓存数据');
      self.setData({
        hasResult: true,
        result: cached.data,
        resultDate: dateStr
      });
      return;
    }

    console.log('[吉时查询] 调用云函数 almanac');
    self.setData({ loading: true });

    app.callCloudFunction('almanac', {
      action: 'query',
      date: dateStr,
      node: node,
      familyMembers: familyMembers
    }).then(function (res) {
      if (self._isUnloaded) return;
      console.log('[吉时查询] 云函数返回:', JSON.stringify(res));
      self.setData({ loading: false });
      
      if (res && res.code === 0 && res.data) {
        wx.setStorageSync(cacheKey, { data: res.data, timestamp: Date.now() });
        self.setData({
          hasResult: true,
          result: res.data,
          resultDate: dateStr
        });
        console.log('[吉时查询] 弹窗显示成功，hasResult:', self.data.hasResult);
      } else {
        console.error('[吉时查询] 云函数返回错误:', res);
        wx.showToast({ title: (res && res.msg) || '查询失败', icon: 'none' });
      }
    }).catch(function (err) {
      if (self._isUnloaded) return;
      console.error('[吉时查询] 云函数调用失败:', err);
      self.setData({ loading: false });
      wx.showToast({ title: '查询失败，请检查网络后重试', icon: 'none', duration: 2000 });
    });
  },

  // 加载近期吉日（主视图）
  loadRecentDays: function () {
    var self = this;
    var node = self.data.currentNode;
    var familyMembers = self.data.familyMembers;
    var viewMode = self.data.viewMode;

    var startDate, days, cacheKey;

    if (viewMode === 'month') {
      // 按月查看模式
      var selectedMonth = self.data.selectedMonth;
      if (!selectedMonth) return;

      var parts = selectedMonth.split('-');
      var year = parseInt(parts[0]);
      var month = parseInt(parts[1]);

      // 从上月最后一天开始扫描，确保能覆盖整个月
      var lastDayOfPrevMonth = new Date(year, month - 1, 0).getDate();
      startDate = year + '-' + self.padZero(month > 1 ? month - 1 : 12) + '-' + lastDayOfPrevMonth;

      // 计算本月天数
      var daysInMonth = new Date(year, month, 0).getDate();
      days = daysInMonth + 1; // +1 覆盖完整月

      cacheKey = 'almanac_month_' + selectedMonth + '_' + node;
    } else {
      // 近30天模式
      startDate = '';
      days = 30;
      cacheKey = 'almanac_recent_' + node;
    }

    // 检查缓存
    var cached = wx.getStorageSync(cacheKey);
    if (cached && (Date.now() - cached.timestamp < self.data.cacheExpire) && cached.data && cached.data.length > 0 && cached.data[0].dateStr) {
      self.setData({ recentDays: cached.data, recentLoading: false });
      return;
    }

    self.setData({ recentLoading: true });

    app.callCloudFunction('almanac', {
      action: 'recentAuspicious',
      startDate: startDate,
      days: days,
      node: node,
      familyMembers: familyMembers
    }).then(function (res) {
      if (self._isUnloaded) return;
      self.setData({ recentLoading: false });
      if (res.code === 0 && res.data) {
        wx.setStorageSync(cacheKey, { data: res.data, timestamp: Date.now() });
        self.setData({ recentDays: res.data });
      }
    }).catch(function () {
      if (self._isUnloaded) return;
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
  },

  // 空方法，阻止事件冒泡
  noop: function () {},

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '「装明白」装修黄历，挑个好日子开工',
      path: '/pages/almanac/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '「装明白」装修黄历，挑个好日子开工',
      query: ''
    };
  }
});
