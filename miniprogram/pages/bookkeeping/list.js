var stagesData = require('../../data/stages.js');

Page({
  data: {
    records: [],
    allRecords: [],
    filterStageId: '',
    filterStage: '',
    filterSubStageId: '',
    filterCategory: '',
    stageOptions: [],
    loading: true
  },

  onLoad: function (options) {
    // 优先读 stage_id，缺失 fallback 到 stage 名并通过 resolveStageIdByName 反查
    var stageId = options ? (decodeURIComponent(options.stage_id || '')) : '';
    var stageName = options ? (decodeURIComponent(options.stage || '')) : '';
    var subStageId = options ? (decodeURIComponent(options.sub_stage_id || '')) : '';
    var categoryName = options ? (decodeURIComponent(options.category || '')) : '';
    if (!stageId && stageName && stageName !== '其他') {
      var type = wx.getStorageSync('decoration_type') || 'rough';
      stageId = stagesData.resolveStageIdByName(stageName, type) || '';
    }
    this._filterStageId = stageId;
    this._filterStage = stageName;
    this._filterSubStageId = subStageId;
    this._filterCategory = categoryName;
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

    // Build stage filter options — value 改为 stage_id
    var stages = stagesData.getStages(typePrefix);
    var stageOptions = [{ name: '全部', value: '' }];
    stages.forEach(function (s) {
      stageOptions.push({ name: s.name, value: s.id });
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
    var filterStageId = this._filterStageId || '';
    var filterStageName = this._filterStage || '';
    var filterSubStageId = this._filterSubStageId || '';
    var filterCategoryName = this._filterCategory || '';
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var filtered = records;

    if (filterStageId) {
      filtered = filtered.filter(function (r) {
        var rStageId = r.stage_id || '';
        if (rStageId) {
          return rStageId === filterStageId;
        }
        if (r.stage && r.stage !== '其他') {
          return stagesData.resolveStageIdByName(r.stage, type) === filterStageId;
        }
        return false;
      });
    }
    if (filterSubStageId) {
      filtered = filtered.filter(function (r) {
        var rSubId = r.sub_stage_id || '';
        if (rSubId) {
          return rSubId === filterSubStageId;
        }
        if (filterCategoryName && r.category) {
          return r.category === filterCategoryName;
        }
        return false;
      });
    }

    this.setData({
      records: filtered,
      allRecords: records,
      filterStageId: filterStageId,
      filterStage: filterStageName,
      filterSubStageId: filterSubStageId,
      filterCategory: filterCategoryName,
      stageOptions: stageOptions || this.data.stageOptions,
      loading: false
    });
  },

  onStageFilter: function (e) {
    var stageId = e.currentTarget.dataset.stage;
    var stageName = '';
    if (stageId) {
      var type = wx.getStorageSync('decoration_type') || 'rough';
      var stages = stagesData.getStages(type);
      for (var i = 0; i < stages.length; i++) {
        if (stages[i].id === stageId) {
          stageName = stages[i].name;
          break;
        }
      }
    }
    this._filterStageId = stageId;
    this._filterStage = stageName;
    this._filterSubStageId = '';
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
      // 规范化阶段/子阶段显示名（历史旧名 → 当前名，保证改名后显示一致）
      stagesData.normalizeRecordDisplay(r);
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
