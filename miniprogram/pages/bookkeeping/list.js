var stagesData = require('../../data/stages.js');

Page({
  data: {
    records: [],
    allRecords: [],
    filterStage: '',
    filterCategory: '',
    stageOptions: [],
    loading: true
  },

  onLoad: function () {
    this.loadRecords();
  },

  onShow: function () {
    this.loadRecords();
  },

  loadRecords: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var self = this;

    // Load local records first
    var localRecords = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    localRecords = this.formatRecords(localRecords);
    this.setData({ records: localRecords, allRecords: localRecords, loading: false });

    // Build stage filter options
    var stages = stagesData.getStages(typePrefix);
    var stageOptions = [{ name: '全部', value: '' }];
    stages.forEach(function (s) {
      stageOptions.push({ name: s.name, value: s.name });
    });
    this.setData({ stageOptions: stageOptions });

    // Then load cloud records
    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', { type: 'list', openid: openid, page: 1, page_size: 200 }).then(function (res) {
        if (res.code === 0) {
          var cloudRecords = self.formatRecords(res.list);
          self.setData({ records: cloudRecords, allRecords: cloudRecords, loading: false });
        }
      }).catch(function () {});
    }
  },

  onStageFilter: function (e) {
    var stage = e.currentTarget.dataset.stage;
    var allRecords = this.data.allRecords;
    if (!stage) {
      this.setData({ records: allRecords, filterStage: '', filterCategory: '' });
    } else {
      var filtered = allRecords.filter(function (r) {
        return (r.stage || '其他') === stage;
      });
      this.setData({ records: filtered, filterStage: stage, filterCategory: '' });
    }
  },

  onRecordTap: function (e) {
    var id = e.currentTarget.dataset.id;
    if (id) {
      wx.navigateTo({ url: '/pages/bookkeeping/detail?id=' + id });
    }
  },

  formatRecords: function (records) {
    records.forEach(function (r) {
      if (r.date) {
        if (r.date.indexOf('T') !== -1) {
          var datePart = r.date.split('T')[0];
          var timePart = r.date.split('T')[1];
          var timeStr = '';
          if (timePart) {
            var hm = timePart.substring(0, 5);
            if (hm !== '00:00') {
              timeStr = ' ' + hm;
            }
          }
          r.dateDisplay = datePart + timeStr;
        } else if (r.date.indexOf(' ') !== -1 && r.date.indexOf(':') !== -1) {
          r.dateDisplay = r.date;
        } else {
          r.dateDisplay = r.date;
        }
      }
    });
    return records;
  }
});
