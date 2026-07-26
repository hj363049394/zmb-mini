var stagesData = require('../../data/stages.js');

// 待触发手机号授权场景队列（避免在 navigateBack 前触发导致弹窗被销毁）
// checkAndShow 改为存入 globalData._pendingPhoneAuthScenes，由 progress/index onShow 消费
function enqueuePendingPhoneAuth(sceneKey, sceneData) {
  var app = getApp();
  if (!app.globalData._pendingPhoneAuthScenes) {
    app.globalData._pendingPhoneAuthScenes = [];
  }
  app.globalData._pendingPhoneAuthScenes.push({ sceneKey: sceneKey, sceneData: sceneData });
}

Page({
  data: {
    amount: '',
    stageList: [],
    selectedStage: '',
    selectedStageId: '',
    selectedCategory: '',
    selectedCategoryId: '',
    subStages: [],
    date: '',
    note: '',
    images: [],
    imageCount: 0,
    // 软装物品关联（V1.7：从软装清单跳转时预填）
    sfItemId: '',
    sfItemName: ''
  },

  onLoad: function (options) {
    var today = new Date();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var dateStr = today.getFullYear() + '-' + (month < 10 ? '0' + month : month) + '-' + (day < 10 ? '0' + day : day);

    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    var stageList = stages.map(function (s) {
      return {
        id: s.id,
        name: s.name,
        icon: s.icon,
        subStages: s.sub_stages.map(function (sub) {
          return { id: sub.id, name: sub.name };
        })
      };
    });

    // 参数解析：支持三种来源
    // 1. 软装清单跳转：sfItemId + sfItemName
    // 2. 子阶段详情页跳转：stage_id + stage(名fallback) + category_id + category(名fallback) + note
    var sfItemId = options.sfItemId || '';
    var sfItemName = options.sfItemName || '';
    var paramStageId = options.stage_id ? decodeURIComponent(options.stage_id) : '';
    var paramStage = options.stage ? decodeURIComponent(options.stage) : '';
    var paramCategoryId = options.category_id ? decodeURIComponent(options.category_id) : '';
    var paramCategory = options.category ? decodeURIComponent(options.category) : '';
    var paramNote = options.note ? decodeURIComponent(options.note) : '';

    var selectedStage = '';
    var selectedStageId = '';
    var selectedCategory = '';
    var selectedCategoryId = '';
    var subStages = [];
    var prefillNote = '';

    if (sfItemId) {
      // 来源1：软装清单预填 软装入住 > 软装
      selectedStage = '软装入住';
      for (var i = 0; i < stageList.length; i++) {
        if (stageList[i].name === selectedStage) {
          selectedStageId = stageList[i].id;
          subStages = stageList[i].subStages;
          for (var k = 0; k < subStages.length; k++) {
            if (subStages[k].name === '软装') {
              selectedCategory = '软装';
              selectedCategoryId = subStages[k].id;
              break;
            }
          }
          break;
        }
      }
      prefillNote = sfItemName || '';
    } else if (paramStageId || paramStage) {
      // 来源2：子阶段详情页带入阶段和子阶段（优先 stage_id，fallback stage 名）
      var matchedStageIdx = -1;
      for (var j = 0; j < stageList.length; j++) {
        if (paramStageId && stageList[j].id === paramStageId) {
          matchedStageIdx = j;
          break;
        }
        if (!paramStageId && paramStage && stageList[j].name === paramStage) {
          matchedStageIdx = j;
          break;
        }
      }
      if (matchedStageIdx >= 0) {
        selectedStage = stageList[matchedStageIdx].name;
        selectedStageId = stageList[matchedStageIdx].id;
        subStages = stageList[matchedStageIdx].subStages;
        // 匹配子阶段（优先 category_id，fallback category 名）
        if (paramCategoryId || paramCategory) {
          for (var m = 0; m < subStages.length; m++) {
            if (paramCategoryId && subStages[m].id === paramCategoryId) {
              selectedCategory = subStages[m].name;
              selectedCategoryId = subStages[m].id;
              break;
            }
            if (!paramCategoryId && paramCategory && subStages[m].name === paramCategory) {
              selectedCategory = subStages[m].name;
              selectedCategoryId = subStages[m].id;
              break;
            }
          }
        }
        if (!selectedCategory && subStages.length > 0) {
          selectedCategory = subStages[0].name;
          selectedCategoryId = subStages[0].id;
        }
      }
      prefillNote = paramNote || '';
    } else {
      // 默认：选中第一个阶段和第一个子阶段
      var firstStage = stageList[0] || { id: '', name: '', subStages: [] };
      selectedStage = firstStage.name;
      selectedStageId = firstStage.id;
      subStages = firstStage.subStages;
      selectedCategory = subStages.length > 0 ? subStages[0].name : '';
      selectedCategoryId = subStages.length > 0 ? subStages[0].id : '';
    }

    this.setData({
      date: dateStr,
      stageList: stageList,
      selectedStage: selectedStage,
      selectedStageId: selectedStageId,
      subStages: subStages,
      selectedCategory: selectedCategory,
      selectedCategoryId: selectedCategoryId,
      note: prefillNote,
      sfItemId: sfItemId,
      sfItemName: sfItemName
    });
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  onAmountInput: function (e) {
    var val = e.detail.value;
    // 限制小数点后最多2位
    if (val.indexOf('.') !== -1) {
      var parts = val.split('.');
      if (parts[1] && parts[1].length > 2) {
        val = parts[0] + '.' + parts[1].substring(0, 2);
      }
    }
    this.setData({ amount: val });
  },

  onStageTap: function (e) {
    var stageId = e.currentTarget.dataset.stageId;
    var stageList = this.data.stageList;
    var subStages = [];
    var stageName = '';
    for (var i = 0; i < stageList.length; i++) {
      if (stageList[i].id === stageId) {
        subStages = stageList[i].subStages;
        stageName = stageList[i].name;
        break;
      }
    }
    this.setData({
      selectedStage: stageName,
      selectedStageId: stageId,
      subStages: subStages,
      selectedCategory: subStages.length > 0 ? subStages[0].name : '',
      selectedCategoryId: subStages.length > 0 ? subStages[0].id : ''
    });
  },

  onCategoryTap: function (e) {
    this.setData({
      selectedCategory: e.currentTarget.dataset.category,
      selectedCategoryId: e.currentTarget.dataset.categoryId || ''
    });
  },

  onDateChange: function (e) {
    this.setData({ date: e.detail.value });
  },

  onNoteInput: function (e) {
    this.setData({ note: e.detail.value });
  },

  // Image upload
  onChooseImage: function () {
    var self = this;
    var remaining = 3 - this.data.images.length;
    if (remaining <= 0) return;

    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        var tempPaths = res.tempFiles.map(function (f) { return f.tempFilePath; });
        // Compress each image to 800px width
        var compressed = [];
        var done = 0;
        tempPaths.forEach(function (path, idx) {
          wx.compressImage({
            src: path,
            quality: 80,
            compressedWidth: 800,
            success: function (cRes) {
              compressed[idx] = cRes.tempFilePath;
            },
            fail: function () {
              compressed[idx] = path; // fallback to original
            },
            complete: function () {
              done++;
              if (done === tempPaths.length) {
                var images = self.data.images.concat(compressed);
                self.setData({ images: images, imageCount: images.length });
              }
            }
          });
        });
      }
    });
  },

  onPreviewImage: function (e) {
    var src = e.currentTarget.dataset.src;
    wx.previewImage({ current: src, urls: this.data.images });
  },

  onRemoveImage: function (e) {
    var idx = e.currentTarget.dataset.index;
    var images = this.data.images;
    images.splice(idx, 1);
    this.setData({ images: images, imageCount: images.length });
  },

  onSave: function () {
    var amount = this.data.amount;
    if (!amount || Number(amount) <= 0) {
      wx.showToast({ title: '请输入金额', icon: 'none' });
      return;
    }

    var app = getApp();
    var openid = app.globalData.openid;
    var self = this;

    var recordData = {
      amount: Math.round(Number(amount) * 100) / 100,
      stage: this.data.selectedStage,
      stage_id: this.data.selectedStageId,
      category: this.data.selectedCategory,
      sub_stage_id: this.data.selectedCategoryId,
      date: this.data.date,
      note: this.data.note || this.data.sfItemName,
      images: [],
      sfItemId: this.data.sfItemId || ''
    };

    // Upload images first if any
    if (this.data.images.length > 0 && app.globalData.cloudAvailable !== false) {
      this.uploadImages(this.data.images, function (fileIDs) {
        recordData.images = fileIDs;
        self.doSave(recordData, openid);
      });
    } else {
      this.doSave(recordData, openid);
    }
  },

  uploadImages: function (imagePaths, callback) {
    var fileIDs = [];
    var count = 0;
    var total = imagePaths.length;

    imagePaths.forEach(function (path, idx) {
      var cloudPath = 'bookkeeping/' + Date.now() + '_' + idx + '.jpg';
      wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: path,
        success: function (res) {
          fileIDs[idx] = res.fileID;
        },
        fail: function () {
          fileIDs[idx] = '';
        },
        complete: function () {
          count++;
          if (count === total) {
            callback(fileIDs.filter(function (f) { return f; }));
          }
        }
      });
    });

    if (total === 0) callback([]);
  },

  doSave: function (recordData, openid) {
    var self = this;
    if (openid && getApp().globalData.cloudAvailable !== false) {
      getApp().callCloudFunction('bookkeeping', {
        type: 'add',
        openid: openid,
        amount: recordData.amount,
        stage: recordData.stage,
        stage_id: recordData.stage_id,
        category: recordData.category,
        sub_stage_id: recordData.sub_stage_id,
        date: recordData.date,
        note: recordData.note,
        images: recordData.images,
        sfItemId: recordData.sfItemId || ''
      }).then(function (res) {
        if (self._isUnloaded) return;
        if (res.code === 0) {
          // 同步保存到本地存储（用于软装清单花费聚合），并用云端 _id 回填本地记录
          self.saveToLocal(recordData, res.record_id);
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        if (self._isUnloaded) return;
        self.saveToLocal(recordData);
      });
    } else {
      this.saveToLocal(recordData);
    }
  },

  saveToLocal: function (recordData, cloudId) {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var record = {
      id: 'book_' + Date.now(),
      amount: recordData.amount,
      stage: recordData.stage,
      stage_id: recordData.stage_id || '',
      category: recordData.category,
      sub_stage_id: recordData.sub_stage_id || '',
      date: recordData.date,
      note: recordData.note,
      sfItemId: recordData.sfItemId || '',
      images: recordData.images || [],
      created_at: new Date().toISOString()
    };
    // 用云端 _id 回填本地记录，保证后续 update/delete/认领 能匹配云端记录
    if (cloudId) record._id = cloudId;
    records.unshift(record);
    wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);
    wx.showToast({ title: '保存成功', icon: 'success' });

    // 手机号授权引导（A1首次记账 / B1持续记账）
    // 延迟到返回主页后触发，避免 navigateBack 销毁页面导致弹窗被浪费
    var billCount = records.length;
    var billAmount = 0;
    for (var i = 0; i < billCount; i++) {
      billAmount += Number(records[i].amount) || 0;
    }
    var sceneData = { billCount: billCount, billAmount: billAmount };
    enqueuePendingPhoneAuth('a1_bill_first', sceneData);
    enqueuePendingPhoneAuth('b1_bill', sceneData);

    setTimeout(function () { wx.navigateBack(); }, 1500);
  }
});
