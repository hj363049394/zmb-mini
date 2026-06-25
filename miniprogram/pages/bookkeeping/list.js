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

  onLoad: function (options) {
    this._filterStage = options ? (decodeURIComponent(options.stage || '')) : '';
    this._filterCategory = options ? (decodeURIComponent(options.category || '')) : '';
    this.loadRecords();
  },

  onShow: function () {
    this.loadRecords();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadRecords: function () {
    var app = getApp();
    var openid = app.globalData.openid;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var self = this;

    // Build stage filter options
    var stages = stagesData.getStages(typePrefix);
    var stageOptions = [{ name: '全部', value: '' }];
    stages.forEach(function (s) {
      stageOptions.push({ name: s.name, value: s.name });
    });

    // Load local records first
    var localRecords = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    localRecords = this.formatRecords(localRecords);
    this.applyFilter(localRecords, stageOptions);

    // Then load cloud records
    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', { type: 'list', openid: openid, page: 1, page_size: 200 }).then(function (res) {
        if (self._isUnloaded) return;
        if (res.code === 0) {
          var cloudRecords = self.formatRecords(res.list);
          self.applyFilter(cloudRecords, stageOptions);
        }
      }).catch(function () {});
    }
  },

  applyFilter: function (records, stageOptions) {
    var filterStage = this._filterStage || '';
    var filterCategory = this._filterCategory || '';
    var filtered = records;

    if (filterStage) {
      filtered = filtered.filter(function (r) {
        return (r.stage || '其他') === filterStage;
      });
    }
    if (filterCategory) {
      filtered = filtered.filter(function (r) {
        return (r.category || '其他') === filterCategory;
      });
    }

    this.setData({
      records: filtered,
      allRecords: records,
      filterStage: filterStage,
      filterCategory: filterCategory,
      stageOptions: stageOptions || this.data.stageOptions,
      loading: false
    });
  },

  onStageFilter: function (e) {
    var stage = e.currentTarget.dataset.stage;
    this._filterStage = stage;
    this._filterCategory = '';
    this.applyFilter(this.data.allRecords);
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
