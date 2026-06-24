Component({
  data: {
    selected: 0,
    color: '#A8A29E',
    selectedColor: '#C2410C',
    list: [
      {
        pagePath: '/pages/progress/index',
        text: '进度',
        iconPath: '/images/tabbar/progress.svg',
        iconActivePath: '/images/tabbar/progress-active.svg'
      },
      {
        pagePath: '/pages/checklist/checklist',
        text: '验收',
        iconPath: '/images/tabbar/checklist.svg',
        iconActivePath: '/images/tabbar/checklist-active.svg'
      },
      {
        pagePath: '/pages/bookkeeping/index',
        text: '记账',
        iconPath: '/images/tabbar/bookkeeping.svg',
        iconActivePath: '/images/tabbar/bookkeeping-active.svg'
      },
      {
        pagePath: '/pages/tucao/index',
        text: '吐槽',
        iconPath: '/images/tabbar/tucao.svg',
        iconActivePath: '/images/tabbar/tucao-active.svg'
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
      wx.switchTab({ url: url });
      this.setData({
        selected: data.index
      });
    }
  }
});
