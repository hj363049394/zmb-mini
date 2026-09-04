Component({
  data: {
    selected: 0,
    color: '#78716C',
    selectedColor: '#C2410C',
    list: [
      {
        pagePath: '/pages/progress/index',
        text: '进度',
        iconPath: '/images/tabbar/progress.svg',
        iconActivePath: '/images/tabbar/progress-active.svg'
      },
      {
        pagePath: '/pages/bookkeeping/index',
        text: '记账',
        iconPath: '/images/tabbar/bookkeeping.svg',
        iconActivePath: '/images/tabbar/bookkeeping-active.svg'
      },
      {
        pagePath: '/pages/square/index',
        text: '广场',
        iconPath: '/images/tabbar/inspiration.svg',
        iconActivePath: '/images/tabbar/inspiration-active.svg'
      },
      {
        pagePath: '/pages/checklist/checklist',
        text: '验收',
        iconPath: '/images/tabbar/checklist.svg',
        iconActivePath: '/images/tabbar/checklist-active.svg'
      },
      {
        pagePath: '/pages/mine/index',
        text: '我的',
        iconPath: '/images/tabbar/mine.svg',
        iconActivePath: '/images/tabbar/mine-active.svg'
      }
    ]
  },
  methods: {
    switchTab: function (e) {
      var data = e.currentTarget.dataset;
      var url = data.path;
      // 防抖：避免快速连续点击导致路由冲突(routeDone with webviewId not found / adapter page not exists)
      if (this._switching) return;
      // 已在当前页则不重复跳转
      if (this.data.selected === data.index) return;
      this._switching = true;
      var self = this;
      // 立即更新选中态，避免视觉延迟
      self.setData({ selected: data.index });
      wx.switchTab({
        url: url,
        success: function () {},
        fail: function (err) {
          console.error('[custom-tab-bar] switchTab fail:', url, err);
          // 跳转失败时恢复选中态到当前页面索引
          var pages = getCurrentPages();
          var currentPath = pages.length > 0 ? ('/' + pages[pages.length - 1].route) : '';
          var activeIndex = 0;
          for (var i = 0; i < self.data.list.length; i++) {
            if (self.data.list[i].pagePath === currentPath) {
              activeIndex = i;
              break;
            }
          }
          self.setData({ selected: activeIndex });
        },
        complete: function () {
          // 延长锁释放时间到 600ms，确保目标页面完成 onLoad/onShow 创建流程
          setTimeout(function () { self._switching = false; }, 600);
        }
      });
    }
  }
});
