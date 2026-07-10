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

          // 批量上传本地离线记账记录（无 _id 的历史数据），保留原始 created_at
          self.uploadLocalOnlyRecords(localOnlyItems, typePrefix);
        }
      }).catch(function () {});
    }
  },

  // 批量上传本地离线记账记录（无 _id 的历史记录）到云端
  // 解决升级用户本地积累的离线记录无法通过编辑同步的问题
  // 安全性：走 add 云函数，写入 openid，不会变成孤儿，不影响认领功能
  // 幂等性：有 _id 的不重复上传；_uploadingLocalOnly 标志防并发
  uploadLocalOnlyRecords: function (localOnlyItems, typePrefix) {
    var self = this;
    if (this._uploadingLocalOnly) return;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;

    // 仅上传无 _id 的本地记录
    var pending = [];
    for (var i = 0; i < localOnlyItems.length; i++) {
      if (!localOnlyItems[i]._id) pending.push(localOnlyItems[i]);
    }
    if (pending.length === 0) return;

    this._uploadingLocalOnly = true;
    console.log('[批量上传] 待上传本地记账记录:', pending.length, '条');

    var uploadOne = function (idx) {
      if (idx >= pending.length) {
        self._uploadingLocalOnly = false;
        console.log('[批量上传] 完成');
        return;
      }
      var item = pending[idx];
      app.callCloudFunction('bookkeeping', {
        type: 'add',
        openid: openid,
        amount: item.amount,
        category: item.category,
        trade: item.trade,
        date: item.date,
        note: item.note || '',
        stage: item.stage || '',
        stage_id: item.stage_id || '',
        sub_stage_id: item.sub_stage_id || '',
        images: item.images || [],
        sfItemId: item.sfItemId || '',
        created_at: item.created_at || ''
      }).then(function (res) {
        if (res && res.code === 0 && res.record_id) {
          // 回填 _id 到本地记录，保证后续编辑/删除能匹配云端
          // V1.14 修复：wx.getStorageSync 返回的已是对象/数组，不需要 JSON.parse
          var curSaved = wx.getStorageSync(typePrefix + '_bookkeepingRecords');
          var curList = Array.isArray(curSaved) ? curSaved : [];
          for (var j = 0; j < curList.length; j++) {
            // 通过本地唯一标识匹配（无 _id 时用 amount+date+note 组合）
            if (!curList[j]._id && curList[j].amount === item.amount &&
                curList[j].date === item.date && curList[j].note === item.note) {
              curList[j]._id = res.record_id;
              break;
            }
          }
          wx.setStorageSync(typePrefix + '_bookkeepingRecords', curList);
        }
        uploadOne(idx + 1);
      }).catch(function (err) {
        console.log('[批量上传] 单条失败', err);
        uploadOne(idx + 1);
      });
    };
    uploadOne(0);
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
    var app = getApp();
    var currentOpenid = app.globalData.openid;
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
      // V1.14 G-3：家庭共享记账归属人显示（非本人记录才显示）
      // V1.14 修复：bookkeeping 集合用 openid（无下划线），需兼容两种字段
      r.showOwner = !r.is_self && !!r.owner_name && (r._openid || r.openid) !== currentOpenid;
    });
    return records;
  }
});
