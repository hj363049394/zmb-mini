var stagesData = require('../../data/stages.js');
var app = getApp();

Page({
  data: {
    recordId: '',
    record: {},
    isEditing: false,
    showDeleteModal: false,
    // 编辑字段
    editAmount: '',
    editCategory: '',
    editStageId: '',
    editSubStageId: '',
    editDate: '',
    editDateDisplay: '',
    editNote: '',
    // 阶段选项
    stageList: [],
    editStage: '',
    editSubStages: [],
    // 编辑图片
    editImages: []
  },

  onLoad: function (options) {
    if (options.id) {
      this.setData({ recordId: options.id });
      this.loadRecord(options.id);
    }

    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var stageList = stages.map(function (s) {
      return {
        id: s.id,
        name: s.name,
        icon: s.icon,
        subStages: s.sub_stages.map(function (sub) { return { id: sub.id, name: sub.name }; })
      };
    });
    this.setData({ stageList: stageList });
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 加载记录数据
  loadRecord: function (id) {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var record = null;

    // 先从本地查找
    for (var i = 0; i < records.length; i++) {
      if (records[i]._id === id || records[i].id === id) {
        record = records[i];
        break;
      }
    }

    // 本地没找到，尝试从云函数获取
    if (!record && app.globalData.openid && app.globalData.cloudAvailable !== false) {
      this.loadFromCloud(id);
      return;
    }

    if (record) {
      // 规范化阶段/子阶段显示名（历史旧名 → 当前名，保证改名后显示一致）
      stagesData.normalizeRecordDisplay(record);
      // 格式化创建时间
      if (record.created_at) {
        record.created_at_display = this.formatTime(record.created_at);
      }
      // 格式化日期显示为 年-月-日 时:分（没有时分则不显示）
      if (record.date) {
        record.dateDisplay = this.formatDateDisplay(record.date);
      }
      this.setData({ record: record });
    }
  },

  // 从云端加载
  loadFromCloud: function (id) {
    var self = this;
    app.callCloudFunction('bookkeeping', {
      type: 'detail',
      openid: app.globalData.openid,
      recordId: id
    }).then(function (res) {
      if (self._isUnloaded) return;
      if (res.code === 0 && res.data) {
        var record = res.data;
        // 规范化阶段/子阶段显示名（历史旧名 → 当前名，保证改名后显示一致）
        stagesData.normalizeRecordDisplay(record);
        if (record.created_at) {
          record.created_at_display = self.formatTime(record.created_at);
        }
        // 格式化日期显示为 年-月-日 时:分（没有时分则不显示）
        if (record.date) {
          record.dateDisplay = self.formatDateDisplay(record.date);
        }
        self.setData({ record: record });
      }
    }).catch(function (err) {
      console.error('加载记录失败:', err);
    });
  },

  // 格式化时间
  formatTime: function (ts) {
    if (!ts) return '';
    var d = new Date(typeof ts === 'string' ? ts.replace(/Z/g, '') : ts);
    if (isNaN(d.getTime())) return '';
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var h = d.getHours();
    var min = d.getMinutes();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day) + ' ' + (h < 10 ? '0' + h : h) + ':' + (min < 10 ? '0' + min : min);
  },

  // 格式化日期显示：年-月-日 时:分（没有时分则不显示时分）
  formatDateDisplay: function (dateStr) {
    if (!dateStr) return '';
    // ISO 格式：2026-06-19T00:00:00.000Z
    if (dateStr.indexOf('T') !== -1) {
      // 直接从字符串提取，避免时区转换问题
      var datePart = dateStr.split('T')[0]; // YYYY-MM-DD
      var timePart = dateStr.split('T')[1]; // HH:mm:ss.sssZ
      var timeStr = '';
      if (timePart) {
        var hm = timePart.substring(0, 5);
        if (hm !== '00:00') {
          timeStr = ' ' + hm;
        }
      }
      return datePart + timeStr;
    }
    // 已格式化格式：YYYY-MM-DD HH:mm
    if (dateStr.indexOf(' ') !== -1 && dateStr.indexOf(':') !== -1) {
      return dateStr;
    }
    // 纯日期：YYYY-MM-DD
    return dateStr;
  },

  // 从日期字符串中提取纯日期部分 YYYY-MM-DD
  extractDateOnly: function (dateStr) {
    if (!dateStr) return '';
    // ISO 格式取 T 前面部分
    if (dateStr.indexOf('T') !== -1) {
      return dateStr.split('T')[0];
    }
    // 已有格式化格式取空格前面部分
    if (dateStr.indexOf(' ') !== -1) {
      return dateStr.split(' ')[0];
    }
    return dateStr;
  },

  // 进入编辑模式
  onEditTap: function () {
    var record = this.data.record;
    var dateStr = this.extractDateOnly(record.date);
    var type = wx.getStorageSync('decoration_type') || 'rough';
    // 优先用 record.stage_id；缺失时走 resolveStageIdByName 兜底（含历史名）；旧格式走 normalizeStageId 补全前缀
    var editStageId = record.stage_id || '';
    if (!editStageId) {
      if (record.stage) {
        editStageId = stagesData.resolveStageIdByName(record.stage, type);
      }
    } else {
      editStageId = stagesData.normalizeStageId(editStageId, type);
    }
    var editStage = record.stage || '其他';
    var editCategory = record.category || '其他';
    var editSubStageId = record.sub_stage_id || '';
    // Find sub-stages for the current stage（优先按 id 匹配，fallback 按 name）
    var editSubStages = [];
    var stageList = this.data.stageList;
    var matched = false;
    for (var i = 0; i < stageList.length; i++) {
      if (editStageId && stageList[i].id === editStageId) {
        editStage = stageList[i].name;
        editSubStages = stageList[i].subStages;
        matched = true;
        break;
      }
    }
    if (!matched) {
      for (var j = 0; j < stageList.length; j++) {
        if (stageList[j].name === editStage) {
          editStageId = stageList[j].id;
          editSubStages = stageList[j].subStages;
          matched = true;
          break;
        }
      }
    }
    if (!matched) {
      editStageId = '';
      editStage = '其他';
    }
    // 缺失 sub_stage_id 时按 category 名在 editSubStages 中匹配
    if (!editSubStageId && editCategory && editSubStages.length > 0) {
      for (var k = 0; k < editSubStages.length; k++) {
        if (editSubStages[k].name === editCategory) {
          editSubStageId = editSubStages[k].id;
          break;
        }
      }
    }
    this.setData({
      isEditing: true,
      editAmount: String(record.amount || ''),
      editStage: editStage,
      editStageId: editStageId,
      editCategory: editCategory,
      editSubStageId: editSubStageId,
      editSubStages: editSubStages,
      editDate: dateStr,
      editDateDisplay: this.formatDateDisplay(record.date),
      editNote: record.note || '',
      editImages: record.images ? record.images.slice() : []
    });
  },

  // 选择阶段
  onEditStageTap: function (e) {
    var stageId = e.currentTarget.dataset.stageId;
    var stageName = e.currentTarget.dataset.stage;
    var stageList = this.data.stageList;
    var subStages = [];
    for (var i = 0; i < stageList.length; i++) {
      if (stageList[i].id === stageId || stageList[i].name === stageName) {
        stageId = stageList[i].id;
        stageName = stageList[i].name;
        subStages = stageList[i].subStages;
        break;
      }
    }
    this.setData({
      editStage: stageName,
      editStageId: stageId,
      editSubStages: subStages,
      editCategory: subStages.length > 0 ? subStages[0].name : '',
      editSubStageId: subStages.length > 0 ? subStages[0].id : ''
    });
  },

  // 取消编辑
  onCancelEdit: function () {
    this.setData({ isEditing: false });
  },

  // 编辑输入
  onEditAmountInput: function (e) {
    var val = e.detail.value;
    // 限制小数点后最多2位
    if (val.indexOf('.') !== -1) {
      var parts = val.split('.');
      if (parts[1] && parts[1].length > 2) {
        val = parts[0] + '.' + parts[1].substring(0, 2);
      }
    }
    this.setData({ editAmount: val });
  },

  onEditCategoryTap: function (e) {
    this.setData({
      editCategory: e.currentTarget.dataset.category,
      editSubStageId: e.currentTarget.dataset.subStageId || ''
    });
  },

  onEditDateChange: function (e) {
    this.setData({ editDate: e.detail.value, editDateDisplay: e.detail.value });
  },

  onEditNoteInput: function (e) {
    this.setData({ editNote: e.detail.value });
  },

  // Edit image management
  onEditChooseImage: function () {
    var self = this;
    var remaining = 3 - this.data.editImages.length;
    if (remaining <= 0) return;

    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        var newPaths = res.tempFiles.map(function (f) { return f.tempFilePath; });
        var compressed = [];
        var done = 0;
        newPaths.forEach(function (path, idx) {
          wx.compressImage({
            src: path,
            quality: 80,
            compressedWidth: 800,
            success: function (cRes) { compressed[idx] = cRes.tempFilePath; },
            fail: function () { compressed[idx] = path; },
            complete: function () {
              done++;
              if (done === newPaths.length) {
                var images = self.data.editImages.concat(compressed);
                self.setData({ editImages: images });
              }
            }
          });
        });
      }
    });
  },

  onEditRemoveImage: function (e) {
    var idx = e.currentTarget.dataset.index;
    var images = this.data.editImages;
    images.splice(idx, 1);
    this.setData({ editImages: images });
  },

  // 预览图片
  onPreviewImage: function (e) {
    var src = e.currentTarget.dataset.src;
    wx.previewImage({ current: src, urls: this.data.record.images || [] });
  },

  // 保存编辑
  onSaveEdit: function () {
    var editAmount = this.data.editAmount;
    if (!editAmount || Number(editAmount) <= 0) {
      wx.showToast({ title: '请输入金额', icon: 'none' });
      return;
    }

    var self = this;
    var editImages = this.data.editImages;

    // Check if there are new local images that need upload (not cloud://)
    var needUpload = false;
    editImages.forEach(function (img) {
      if (img && img.indexOf('cloud://') !== 0) needUpload = true;
    });

    if (needUpload && app.globalData.cloudAvailable !== false) {
      this.uploadEditImages(editImages, function (finalImages) {
        self.doSaveEdit(finalImages);
      });
    } else {
      this.doSaveEdit(editImages);
    }
  },

  uploadEditImages: function (images, callback) {
    var fileIDs = [];
    var count = 0;
    var total = images.length;

    images.forEach(function (path, idx) {
      if (path && path.indexOf('cloud://') === 0) {
        fileIDs[idx] = path;
        count++;
        if (count === total) callback(fileIDs.filter(function (f) { return f; }));
        return;
      }
      var cloudPath = 'bookkeeping/' + Date.now() + '_' + idx + '.jpg';
      wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: path,
        success: function (res) { fileIDs[idx] = res.fileID; },
        fail: function () { fileIDs[idx] = ''; },
        complete: function () {
          count++;
          if (count === total) callback(fileIDs.filter(function (f) { return f; }));
        }
      });
    });

    if (total === 0) callback([]);
  },

  doSaveEdit: function (finalImages) {
    var updatedRecord = {
      _id: this.data.recordId,
      amount: Math.round(Number(this.data.editAmount) * 100) / 100,
      stage: this.data.editStage,
      stage_id: this.data.editStageId || '',
      category: this.data.editCategory,
      sub_stage_id: this.data.editSubStageId || '',
      date: this.data.editDate,
      note: this.data.editNote,
      images: finalImages
    };

    var self = this;

    // 更新本地数据
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var found = false;
    for (var i = 0; i < records.length; i++) {
      if (records[i]._id === self.data.recordId || records[i].id === self.data.recordId) {
        // 保留原有字段
        updatedRecord.created_at = records[i].created_at;
        updatedRecord.created_at_display = records[i].created_at_display;
        if (records[i]._id) updatedRecord._id = records[i]._id;
        if (records[i].id) updatedRecord.id = records[i].id;
        records[i] = updatedRecord;
        found = true;
        break;
      }
    }

    if (found) {
      wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);
      this.recalcSummary(records, typePrefix);
    }

    // 更新云端数据
    if (app.globalData.openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', {
        type: 'update',
        openid: app.globalData.openid,
        recordId: self.data.recordId,
        amount: updatedRecord.amount,
        stage: updatedRecord.stage,
        stage_id: updatedRecord.stage_id,
        category: updatedRecord.category,
        sub_stage_id: updatedRecord.sub_stage_id,
        date: updatedRecord.date,
        note: updatedRecord.note,
        images: updatedRecord.images
      }).then(function (res) {
        console.log('云端更新成功:', res);
      }).catch(function (err) {
        console.error('云端更新失败:', err);
      });
    }

    // 更新页面显示
    if (updatedRecord.created_at && !updatedRecord.created_at_display) {
      updatedRecord.created_at_display = this.formatTime(updatedRecord.created_at);
    }
    updatedRecord.dateDisplay = this.formatDateDisplay(updatedRecord.date);
    this.setData({
      record: updatedRecord,
      isEditing: false
    });

    wx.showToast({ title: '修改成功', icon: 'success' });
  },

  // 显示删除确认弹窗
  onShowDelete: function () {
    this.setData({ showDeleteModal: true });
  },

  // 取消删除
  onCancelDelete: function () {
    this.setData({ showDeleteModal: false });
  },

  // 确认删除
  onConfirmDelete: function () {
    var self = this;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

    // 删除云存储图片
    var images = this.data.record.images || [];
    if (images.length > 0 && app.globalData.cloudAvailable !== false) {
      images.forEach(function (fileID) {
        if (fileID && fileID.indexOf('cloud://') === 0) {
          wx.cloud.deleteFile({ fileList: [fileID] }).catch(function () {});
        }
      });
    }

    // 删除本地数据
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var newRecords = records.filter(function (r) {
      return r._id !== self.data.recordId && r.id !== self.data.recordId;
    });
    wx.setStorageSync(typePrefix + '_bookkeepingRecords', newRecords);
    this.recalcSummary(newRecords, typePrefix);

    // 删除云端数据
    if (app.globalData.openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', {
        type: 'delete',
        openid: app.globalData.openid,
        recordId: self.data.recordId
      }).then(function (res) {
        console.log('云端删除成功:', res);
      }).catch(function (err) {
        console.error('云端删除失败:', err);
      });
    }

    wx.showToast({ title: '已删除', icon: 'success' });
    setTimeout(function () {
      wx.navigateBack();
    }, 1500);
  },

  // 重新计算汇总
  recalcSummary: function (records, typePrefix) {
    var today = new Date();
    var todayStr = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
    var monthStr = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2);

    var total = 0, todayTotal = 0, monthTotal = 0;
    records.forEach(function (r) {
      var amt = Number(r.amount) || 0;
      total += amt;
      var dateOnly = r.date ? r.date.split('T')[0].split(' ')[0] : '';
      if (dateOnly === todayStr) todayTotal += amt;
      if (dateOnly && dateOnly.indexOf(monthStr) === 0) monthTotal += amt;
    });

    // V1.14：累加后截断到小数点后2位，避免浮点数精度问题
    var summary = {
      total: Math.round(total * 100) / 100,
      today: Math.round(todayTotal * 100) / 100,
      month: Math.round(monthTotal * 100) / 100
    };
    wx.setStorageSync(typePrefix + '_bookkeepingSummary', summary);
  },

  noop: function () {},

  // 分享给朋友
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」管理装修记账，一起装个家',
      path: '/pages/bookkeeping/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」管理装修记账，一起装个家',
      query: ''
    };
  }
});
