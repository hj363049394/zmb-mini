/**
 * 灵感广场首页 V2.0
 *
 * 三 Tab 结构：
 *   - 案例：调用 getDiscoverFeed 加载瀑布流（核心新增）
 *   - 吐槽：跳转 pages/tucao/index（复用现有功能，不重建）
 *   - 我的灵感：跳转 pages/inspiration/index（保留原功能）
 *
 * 设计要点：
 *   - 案例 Tab 支持排序（推荐/最新/最热）和筛选（空间/风格）
 *   - 外部可通过 URL 参数 stageId 带入阶段筛选（来自进度页交叉入口）
 *   - onShow 时若案例列表为空则自动加载，避免返回后白屏
 *   - 卸载守卫 _isUnloaded 防止异步回调污染已销毁页面
 */

var app = getApp();

var PAGE_SIZE = 20;
var SPACE_OPTIONS = ['', '客厅', '卧室', '厨房', '卫生间', '阳台', '书房', '玄关', '餐厅'];
var STYLE_OPTIONS = ['', '现代简约', '北欧', '日式', '中式', '美式', '工业风', '轻奢', '原木风'];

Page({
  data: {
    // Tab 切换
    activeTab: 'case', // case / tucao / mine
    // 案例列表
    caseList: [],
    casePageNum: 0,
    caseTotal: 0,
    caseHasMore: true,
    caseLoading: false,
    caseEmpty: false,
    // 排序与筛选
    caseSort: 'recommend', // recommend / latest / hot
    filterSpace: '',
    filterStyle: '',
    // 筛选器展开
    filterVisible: false,
    spaceOptions: SPACE_OPTIONS,
    styleOptions: STYLE_OPTIONS,
    // 外部阶段筛选（来自进度页跳转）
    externalStageName: '',
    // 我的灵感 Tab 懒加载标记（首次切到 mine 时创建组件，之后保持）
    mineTabLoaded: false
  },

  onLoad: function (options) {
    options = options || {};
    // 支持外部带入阶段筛选（来自进度页"本阶段大家都在看"）
    if (options.stageId) {
      this._externalStageId = options.stageId;
    }
    if (options.stageName) {
      try {
        this.setData({ externalStageName: decodeURIComponent(options.stageName) });
      } catch (e) {
        console.warn('[square/index] stageName decode error:', e);
      }
    }
    // 支持外部指定初始 Tab
    if (options.tab === 'tucao') {
      this.setData({ activeTab: 'tucao' });
    }
    this.loadCaseList(true);
  },

  onShow: function () {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    // 处理待切换 Tab（如收藏案例后引导跳转）
    var app = getApp();
    var pendingTab = app && app.globalData && app.globalData.pendingSquareTab;
    if (pendingTab && pendingTab !== this.data.activeTab) {
      app.globalData.pendingSquareTab = '';
      this.switchTab({ currentTarget: { dataset: { tab: pendingTab } } });
    }
    // 案例 Tab：发布/编辑成功后强制刷新（globalData.squareNeedRefresh 标记）
    if (this.data.activeTab === 'case' && app && app.globalData && app.globalData.squareNeedRefresh) {
      app.globalData.squareNeedRefresh = false;
      if (!this.data.caseLoading) {
        this.loadCaseList(true);
      }
    }
    // 案例列表为空时自动加载（从发布页返回场景）
    if (this.data.activeTab === 'case' && this.data.caseList.length === 0 && !this.data.caseLoading) {
      this.loadCaseList(true);
    }
    // 我的灵感 Tab：转发 onShow 到组件，刷新数据
    if (this.data.activeTab === 'mine' && this.data.mineTabLoaded) {
      var inspView = this.selectComponent('#inspirationView');
      if (inspView) inspView.onPageShow();
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  onPullDownRefresh: function () {
    var self = this;
    if (this.data.activeTab === 'case') {
      this.loadCaseList(true, function () {
        wx.stopPullDownRefresh();
      });
    } else if (this.data.activeTab === 'mine') {
      var inspView = this.selectComponent('#inspirationView');
      if (inspView) inspView.onPageShow();
      wx.stopPullDownRefresh();
    } else {
      wx.stopPullDownRefresh();
    }
  },

  onReachBottom: function () {
    if (this.data.activeTab === 'case' && this.data.caseHasMore && !this.data.caseLoading) {
      this.loadCaseList(false);
    }
  },

  // ========== Tab 切换 ==========
  switchTab: function (e) {
    var tab = e.currentTarget.dataset.tab;
    if (tab === this.data.activeTab) return;

    if (tab === 'tucao') {
      // 吐槽 Tab：跳转到现有吐槽页（复用功能，不重建）
      wx.navigateTo({ url: '/pages/tucao/index' });
      // 立即切回案例 Tab，避免停留空白
      return;
    }

    if (tab === 'mine') {
      // 我的灵感 Tab：内嵌组件，首次切换时懒加载
      this.setData({ activeTab: 'mine', mineTabLoaded: true });
      // 组件 attached 会自动加载数据，onShow 时再刷新
      return;
    }

    this.setData({ activeTab: tab });
  },

  // ========== 案例列表加载 ==========
  loadCaseList: function (reset, callback) {
    if (this.data.caseLoading) {
      if (callback) callback();
      return;
    }
    var pageNum = reset ? 1 : this.data.casePageNum + 1;
    this.setData({ caseLoading: true });

    var payload = {
      action: 'getDiscoverFeed',
      sort: this.data.caseSort,
      pageSize: PAGE_SIZE,
      pageNum: pageNum
    };
    if (this.data.filterSpace) payload.space = this.data.filterSpace;
    if (this.data.filterStyle) payload.style = this.data.filterStyle;
    if (this._externalStageId) payload.stageId = this._externalStageId;

    app.callCloudFunction('square', payload).then(function (res) {
      if (this._isUnloaded) return;
      if (res && res.code === 200 && res.data) {
        var newList = res.data.list || [];
        var merged = reset ? newList : this.data.caseList.concat(newList);
        this.setData({
          caseList: merged,
          casePageNum: pageNum,
          caseTotal: res.data.total || 0,
          caseHasMore: res.data.hasMore !== false,
          caseEmpty: merged.length === 0,
          caseLoading: false
        });
      } else {
        this.setData({ caseLoading: false, caseEmpty: this.data.caseList.length === 0 });
        wx.showToast({ title: (res && res.message) || '加载失败', icon: 'none' });
      }
      if (callback) callback();
    }.bind(this)).catch(function (err) {
      if (this._isUnloaded) return;
      console.error('[square] 加载案例失败:', err);
      this.setData({ caseLoading: false, caseEmpty: this.data.caseList.length === 0 });
      wx.showToast({ title: '网络异常', icon: 'none' });
      if (callback) callback();
    }.bind(this));
  },

  // ========== 排序切换 ==========
  switchSort: function (e) {
    var sort = e.currentTarget.dataset.sort;
    if (sort === this.data.caseSort) return;
    this.setData({ caseSort: sort });
    this.loadCaseList(true);
  },

  // ========== 筛选器 ==========
  toggleFilter: function () {
    this.setData({ filterVisible: !this.data.filterVisible });
  },

  closeFilter: function () {
    this.setData({ filterVisible: false });
  },

  selectSpace: function (e) {
    var space = e.currentTarget.dataset.space;
    this.setData({ filterSpace: space, filterVisible: false });
    this.loadCaseList(true);
  },

  selectStyle: function (e) {
    var style = e.currentTarget.dataset.style;
    this.setData({ filterStyle: style, filterVisible: false });
    this.loadCaseList(true);
  },

  clearFilter: function () {
    this.setData({ filterSpace: '', filterStyle: '', filterVisible: false });
    this.loadCaseList(true);
  },

  // ========== 案例点击 ==========
  onTapCase: function (e) {
    var caseId = e.currentTarget.dataset.id;
    if (!caseId) return;
    wx.navigateTo({ url: '/pages/square/case-detail?id=' + caseId });
  },

  // ========== 发布入口 ==========
  onTapPublish: function () {
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/square/case-publish' });
  },

  // 阻止遮罩滚动穿透
  noop: function () {},

  // 分享（V2.5.5：灵感广场 → 广场）
  onShareAppMessage: function () {
    return {
      title: '装明白广场 · 看真实装修案例，找你的灵感',
      path: '/pages/square/index'
    };
  },

  onShareTimeline: function () {
    return {
      title: '装明白广场 · 看真实装修案例，找你的灵感',
      query: ''
    };
  }
});
