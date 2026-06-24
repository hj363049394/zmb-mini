Component({
  data: {
    selected: 0,
    color: '#A8A29E',
    selectedColor: '#C2410C',
    list: [
      {
        pagePath: '/pages/progress/index',
        text: '进度',
        // 进度时间线图标
        iconSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 12H7L9 6L13 18L15 12H21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="3" cy="12" r="1.5" fill="currentColor"/><circle cx="21" cy="12" r="1.5" fill="currentColor"/></svg>',
        iconActiveSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 12H7L9 6L13 18L15 12H21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="3" cy="12" r="2" fill="currentColor"/><circle cx="21" cy="12" r="2" fill="currentColor"/></svg>'
      },
      {
        pagePath: '/pages/checklist/checklist',
        text: '验收',
        // 盾牌+对勾图标
        iconSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3L4 6V12C4 16.5 7.5 20.5 12 21.5C16.5 20.5 20 16.5 20 12V6L12 3Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 12L11 14L15 10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        iconActiveSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3L4 6V12C4 16.5 7.5 20.5 12 21.5C16.5 20.5 20 16.5 20 12V6L12 3Z" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 12L11 14L15 10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      },
      {
        pagePath: '/pages/bookkeeping/index',
        text: '记账',
        // 账本图标
        iconSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 4H17C18.1 4 19 4.9 19 6V20L17 19L15 20L13 19L11 20L9 19L7 20L5 19V4Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 9H15M9 13H13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        iconActiveSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 4H17C18.1 4 19 4.9 19 6V20L17 19L15 20L13 19L11 20L9 19L7 20L5 19V4Z" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 9H15M9 13H13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
      },
      {
        pagePath: '/pages/tucao/index',
        text: '吐槽',
        // 对话气泡+感叹号图标
        iconSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 5C4 4.4 4.4 4 5 4H19C19.6 4 20 4.4 20 5V15C20 15.6 19.6 16 19 16H13L8 20V16H5C4.4 16 4 15.6 4 15V5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 7.5V11.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1" fill="currentColor"/></svg>',
        iconActiveSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 5C4 4.4 4.4 4 5 4H19C19.6 4 20 4.4 20 5V15C20 15.6 19.6 16 19 16H13L8 20V16H5C4.4 16 4 15.6 4 15V5Z" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 7.5V11.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.2" fill="currentColor"/></svg>'
      },
      {
        pagePath: '/pages/mine/index',
        text: '我的',
        // 人物轮廓图标
        iconSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="2"/><path d="M4 21C4 16.5 7.5 13 12 13C16.5 13 20 16.5 20 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        iconActiveSvg: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="8" r="4" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2"/><path d="M4 21C4 16.5 7.5 13 12 13C16.5 13 20 16.5 20 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
      }
    ]
  },
  lifetimes: {
    attached: function () {
      // rich-text 为隔离渲染上下文，currentColor 无法继承父元素 color
      // 在此将模板中的 currentColor 替换为实际色值
      var normalColor = this.data.color;
      var activeColor = this.data.selectedColor;
      var list = this.data.list.map(function (item) {
        return Object.assign({}, item, {
          iconSvg: item.iconSvg.replace(/currentColor/g, normalColor),
          iconActiveSvg: item.iconActiveSvg.replace(/currentColor/g, activeColor)
        });
      });
      this.setData({ list: list });
    }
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
