Page({
  data: {
    currentTab: 'candidate',
    tabs: [
      { key: 'candidate', name: '候选人' },
      { key: 'selected', name: '已选定' }
    ],
    workers: [],
    filteredWorkers: [],
    candidateCount: 0,
    selectedCount: 0
  },

  onLoad: function() {
    this.loadWorkers();
  },

  onShow: function() {
    this.loadWorkers();
  },

  loadWorkers: function() {
    var saved = wx.getStorageSync('workers');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }
    this.setData({ workers: list });
    this.filterWorkers();
  },

  filterWorkers: function() {
    var tab = this.data.currentTab;
    var workers = this.data.workers;
    var candidateCount = workers.filter(function(item) { return item.status === 'candidate'; }).length;
    var selectedCount = workers.filter(function(item) { return item.status === 'selected'; }).length;
    var list = workers.filter(function(item) {
      return item.status === tab;
    });
    this.setData({ filteredWorkers: list, candidateCount: candidateCount, selectedCount: selectedCount });
  },

  switchTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ currentTab: tab });
    this.filterWorkers();
  },

  addWorker: function() {
    wx.navigateTo({ url: '/pages/worker/add' });
  },

  goToDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/worker/detail?id=' + id });
  },

  makeCall: function(e) {
    var phone = e.currentTarget.dataset.phone;
    if (!phone) {
      wx.showToast({ title: '暂无联系电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({ phoneNumber: phone });
  }
});
