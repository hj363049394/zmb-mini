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

    // Then load cloud records and merge local-only items
    if (openid && app.globalData.cloudAvailable !== false) {
      // 收集本地记录的 _id，用于精准认领自己的孤儿记录（旧 add 未写 openid 的情况）
      var localIds = [];
      for (var k = 0; k < localRecords.length; k++) {
        if (localRecords[k]._id) localIds.push(localRecords[k]._id);
      }

      app.callCloudFunction('bookkeeping', {
        type: 'list',
        openid: openid,
        page: 1,
        page_size: 200,
        localIds: localIds
      }).then(function (res) {
        if (self._isUnloaded) return;
        if (res.code === 0) {
          var cloudRecords = self.formatRecords(res.list);
          // 合并：保留本地未同步到云端的项（无 _id 的为本地新增/编辑，云端还没拉到）
          // 参照 inspiration/index.js 的合并逻辑
          var localOnlyItems = localRecords.filter(function (localItem) {
            if (!localItem._id) return true; // 本地新增未同步
            // 检查云端是否还存在这条
            for (var i = 0; i < cloudRecords.length; i++) {
              if (cloudRecords[i]._id === localItem._id) return false;
            }
            // 本地有 _id 但云端没有 —— 可能是云端删除未同步回本地，保守起见保留
            return true;
          });

          // 合并：云端全量 + 本地独有项（去重 by _id）
          var mergedList = cloudRecords.slice();
          var cloudIds = {};
          for (var i = 0; i < cloudRecords.length; i++) {
            if (cloudRecords[i]._id) cloudIds[cloudRecords[i]._id] = true;
          }
          for (var j = 0; j < localOnlyItems.length; j++) {
            if (localOnlyItems[j]._id && cloudIds[localOnlyItems[j]._id]) continue;
            mergedList.push(localOnlyItems[j]);
          }

          // 按 created_at 降序
          mergedList.sort(function (a, b) {
            var ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            var tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (isNaN(ta)) ta = 0;
            if (isNaN(tb)) tb = 0;
            return tb - ta;
          });

          // 写回本地缓存
          wx.setStorageSync(typePrefix + '_bookkeepingRecords', mergedList);
          self.applyFilter(mergedList, stageOptions);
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
