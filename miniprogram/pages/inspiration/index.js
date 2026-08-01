/**
 * 灵感图页（薄包装）
 *
 * V2.0：核心逻辑已提取到 components/inspiration-view 组件，
 * 本文件仅负责页面级生命周期转发和分享配置。
 * 灵感广场 Tab 内嵌同一组件，确保两处体验完全一致。
 */
Page({
  onShareAppMessage: function () {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      path: '/pages/inspiration/index'
    };
  },

  onShareTimeline: function () {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      query: ''
    };
  },

  onShow: function () {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    // 转发 onShow 到组件
    var inspView = this.selectComponent('#inspirationView');
    if (inspView) inspView.onPageShow();
  }
});
