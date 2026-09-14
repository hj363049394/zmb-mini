/**
 * 灵感广场 V2.0 - 案例发布页
 *
 * 功能：
 *   1. 必填：空间类型 / 装修风格 / 照片（1-6 张）
 *   2. 选填：花费 / 耗时 / 面积 / 文字说明
 *   3. 隐私：默认匿名，可选展示昵称
 *   4. 场景化入口带入数据：从灵感图 / 进度 / 验收 / 软装清单进入时自动填充字段
 *   5. 内容安全检测由云函数 publishCase 完成
 *
 * URL 参数（场景化入口）：
 *   - from=inspiration&images=xxx&stageId=xxx&stageName=xxx&subStageId=xxx&subStageName=xxx&space=xxx&style=xxx&note=xxx
 *   - from=progress&stageId=xxx&stageName=xxx&subStageId=xxx&subStageName=xxx&renovationType=xxx
 *   - from=checklist&stageId=xxx&stageName=xxx&images=xxx&hasInspectionRecord=1
 *   - from=softFurnishing&space=xxx&cost=xxx
 */

var app = getApp();

var SPACE_OPTIONS = ['全屋', '客厅', '卧室', '厨房', '卫生间', '阳台', '书房', '玄关', '餐厅'];
var STYLE_OPTIONS = ['现代简约', '北欧', '日式', '中式', '美式', '工业风', '轻奢', '原木风'];
var RENOVATION_OPTIONS = [
  { id: 'rough', name: '毛坯房' },
  { id: 'second', name: '二手房' },
  { id: 'partial', name: '局部改造' },
  { id: 'luxury', name: '精装房' }
];
var MAX_PHOTOS = 10;
var MAX_NOTE_LENGTH = 1000;

Page({
  data: {
    // 表单字段
    title: '',
    space: '',
    spaceList: [],       // 空间类型多选
    style: '',
    renovationType: '',
    photos: [],          // cloud:// fileIDs
    localPhotos: [],     // 本地临时路径（用于预览）
    coverIndex: 0,       // 封面图索引（默认第一张）
    cost: '',
    duration: '',
    spaceArea: '',
    userNote: '',
    isAnonymous: true,
    contentType: 'real_case', // real_case / inspiration
    // 阶段关联（场景化带入）
    stageId: '',
    stageName: '',
    subStageId: '',
    subStageName: '',
    hasInspectionRecord: false,
    // 选项数据
    spaceOptions: SPACE_OPTIONS,
    styleOptions: STYLE_OPTIONS,
    renovationOptions: RENOVATION_OPTIONS,
    maxPhotos: MAX_PHOTOS,
    maxNoteLength: MAX_NOTE_LENGTH,
    // UI 状态
    submitting: false,
    // 来源标识
    fromSource: '',
    // 弹窗
    showSpacePicker: false,
    showStylePicker: false,
    showRenoPicker: false,
    // 管理员模式
    isAdmin: false,
    isOfficialMode: false,
    titleTapCount: 0,
    // 编辑模式
    isEditMode: false,
    editCaseId: ''
  },

  onLoad: function (options) {
    if (!options) options = {};

    // 编辑模式：带 id 参数进入
    if (options.id) {
      this.setData({ isEditMode: true, editCaseId: options.id });
      this._loadCaseForEdit(options.id);
      this._checkAdmin();
      return;
    }

    this._applySceneParams(options);

    // 登录校验
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录后再发布', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1200);
      return;
    }

    // 装修类型默认值：从本地存储读
    if (!this.data.renovationType) {
      var t = wx.getStorageSync('decoration_type') || 'rough';
      this.setData({ renovationType: t });
    }

    // 检查管理员身份
    this._checkAdmin();
  },

  // 编辑模式：加载已有案例数据
  _loadCaseForEdit: function (caseId) {
    var self = this;
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1200);
      return;
    }
    wx.showLoading({ title: '加载中...', mask: true });
    app.callCloudFunction('square', {
      action: 'getCaseDetail',
      caseId: caseId,
      openid: openid
    }).then(function (res) {
      wx.hideLoading();
      if (res && res.code === 200 && res.data) {
        var d = res.data;
        // 权限校验：仅作者本人或管理员可编辑
        if (d._openid !== openid && !self.data.isAdmin) {
          wx.showToast({ title: '无权限编辑此案例', icon: 'none' });
          setTimeout(function () { wx.navigateBack(); }, 1200);
          return;
        }
        self.setData({
          space: d.space || '',
          spaceList: d.spaceList || (d.space ? [d.space] : []),
          title: d.title || '',
          style: d.style || '',
          renovationType: d.renovationType || '',
          photos: d.photos || [],
          localPhotos: d.photos || [],
          coverIndex: d.coverIndex || 0,
          cost: d.cost ? String(d.cost) : '',
          duration: d.duration ? String(d.duration) : '',
          spaceArea: d.spaceArea ? String(d.spaceArea) : '',
          userNote: d.userNote || '',
          isAnonymous: d.isAnonymous !== false,
          contentType: d.contentType || 'real_case',
          stageId: d.stageId || '',
          stageName: d.stageNameSnapshot || '',
          subStageId: d.subStageId || '',
          subStageName: d.subStageNameSnapshot || '',
          hasInspectionRecord: !!d.hasInspectionRecord
        });
        wx.setNavigationBarTitle({ title: '编辑案例' });
      } else {
        wx.showToast({ title: (res && res.message) || '加载失败', icon: 'none' });
        setTimeout(function () { wx.navigateBack(); }, 1200);
      }
    }).catch(function (err) {
      wx.hideLoading();
      console.error('[case-publish] 加载案例失败:', err);
      wx.showToast({ title: '网络异常', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 1200);
    });
  },

  // 检查是否管理员
  _checkAdmin: function () {
    var self = this;
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      console.warn('[case-publish] 跳过管理员检查：openid 为空或本地开发用户');
      return;
    }
    app.callCloudFunction('square', { action: 'checkAdmin', openid: openid }).then(function (res) {
      console.log('[case-publish] checkAdmin 返回:', JSON.stringify(res));
      if (res && res.code === 200 && res.data && res.data.isAdmin) {
        self.setData({ isAdmin: true });
        console.log('[case-publish] 管理员模式已激活，可点击标题 5 次切换官方案例模式');
      } else {
        console.warn('[case-publish] 非管理员，当前 openid:', res && res.data && res.data.openid);
      }
    }).catch(function (err) {
      console.warn('[case-publish] 管理员检查失败:', err);
    });
  },

  // 连续点击标题 5 次激活官方案例模式（仅管理员生效）
  onTapTitle: function () {
    if (!this.data.isAdmin) return;
    var count = this.data.titleTapCount + 1;
    if (count >= 5) {
      var newMode = !this.data.isOfficialMode;
      this.setData({ isOfficialMode: newMode, titleTapCount: 0 });
      wx.showToast({
        title: newMode ? '已切换至官方案例模式' : '已切换至普通模式',
        icon: 'none'
      });
    } else {
      this.setData({ titleTapCount: count });
      if (count >= 3) {
        wx.showToast({ title: '再点 ' + (5 - count) + ' 次切换官方案例', icon: 'none', duration: 800 });
      }
    }
  },

  // 应用场景化入口参数
  _applySceneParams: function (options) {
    var patch = {};
    if (options.from) patch.fromSource = options.from;

    // 灵感图发布：图片可直接带入
    if (options.images) {
      try {
        var imgs = JSON.parse(decodeURIComponent(options.images));
        if (Array.isArray(imgs) && imgs.length > 0) {
          patch.photos = imgs.slice(0, MAX_PHOTOS);
          patch.localPhotos = imgs.slice(0, MAX_PHOTOS);
          // 从灵感图发到案例 → contentType 标记为 inspiration
          if (options.from === 'inspiration') {
            patch.contentType = 'inspiration';
          }
        }
      } catch (e) {}
    }

    if (options.stageId) patch.stageId = decodeURIComponent(options.stageId);
    if (options.stageName) patch.stageName = decodeURIComponent(options.stageName);
    if (options.subStageId) patch.subStageId = decodeURIComponent(options.subStageId);
    if (options.subStageName) patch.subStageName = decodeURIComponent(options.subStageName);
    if (options.space) {
      var sp = decodeURIComponent(options.space);
      patch.space = sp;
      patch.spaceList = [sp];
    }
    if (options.style) patch.style = decodeURIComponent(options.style);
    if (options.renovationType) patch.renovationType = decodeURIComponent(options.renovationType);
    if (options.note) patch.userNote = decodeURIComponent(options.note);
    if (options.cost) patch.cost = decodeURIComponent(options.cost);
    if (options.hasInspectionRecord === '1') patch.hasInspectionRecord = true;

    if (Object.keys(patch).length > 0) {
      this.setData(patch);
    }
  },

  // ========== 图片选择 ==========
  onChoosePhoto: function () {
    var self = this;
    if (this.data.photos.length >= MAX_PHOTOS) {
      wx.showToast({ title: '最多上传 ' + MAX_PHOTOS + ' 张', icon: 'none' });
      return;
    }
    var remain = MAX_PHOTOS - this.data.photos.length;
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        var newFiles = res.tempFiles || [];
        var newLocalList = newFiles.map(function (f) { return f.tempFilePath; });
        var allLocal = self.data.localPhotos.concat(newLocalList).slice(0, MAX_PHOTOS);
        self.setData({ localPhotos: allLocal });
      }
    });
  },

  // 预览图片
  onPreviewPhoto: function (e) {
    var idx = e.currentTarget.dataset.index;
    wx.previewImage({
      current: this.data.localPhotos[idx],
      urls: this.data.localPhotos
    });
  },

  // 删除图片
  onDeletePhoto: function (e) {
    var idx = e.currentTarget.dataset.index;
    var localPhotos = this.data.localPhotos.slice();
    var photos = this.data.photos.slice();
    localPhotos.splice(idx, 1);
    photos.splice(idx, 1);
    // 同步 coverIndex：删的是封面 → 回退到第一张；删的在封面之前 → 封面索引前移
    var coverIndex = this.data.coverIndex;
    if (idx === coverIndex) {
      coverIndex = 0;
    } else if (idx < coverIndex) {
      coverIndex = coverIndex - 1;
    }
    if (coverIndex >= localPhotos.length) coverIndex = 0;
    this.setData({ localPhotos: localPhotos, photos: photos, coverIndex: coverIndex });
  },

  // 设为封面
  onSetCover: function (e) {
    var idx = e.currentTarget.dataset.index;
    this.setData({ coverIndex: idx });
    wx.showToast({ title: '已设为封面', icon: 'none', duration: 800 });
  },

  // ========== 表单输入 ==========
  onInputCost: function (e) {
    this.setData({ cost: e.detail.value });
  },
  onInputTitle: function (e) {
    this.setData({ title: e.detail.value });
  },
  onInputDuration: function (e) {
    this.setData({ duration: e.detail.value });
  },
  onInputSpaceArea: function (e) {
    this.setData({ spaceArea: e.detail.value });
  },
  onInputNote: function (e) {
    var val = e.detail.value || '';
    if (val.length > MAX_NOTE_LENGTH) val = val.slice(0, MAX_NOTE_LENGTH);
    this.setData({ userNote: val });
  },

  // 匿名开关
  onToggleAnonymous: function (e) {
    this.setData({ isAnonymous: e.detail.value });
  },

  // 内容类型切换（实拍 / 灵感参考）
  onToggleContentType: function (e) {
    var val = e.detail.value;
    this.setData({ contentType: val ? 'inspiration' : 'real_case' });
  },

  // 选择器弹窗
  openSpacePicker: function () { this.setData({ showSpacePicker: true }); },
  openStylePicker: function () { this.setData({ showStylePicker: true }); },
  openRenoPicker: function () { this.setData({ showRenoPicker: true }); },
  closePicker: function () {
    this.setData({ showSpacePicker: false, showStylePicker: false, showRenoPicker: false });
  },
  noop: function () {},

  onSelectSpace: function (e) {
    // 多选切换
    var val = e.currentTarget.dataset.value;
    var list = this.data.spaceList.slice();
    var idx = list.indexOf(val);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(val);
    }
    this.setData({ spaceList: list });
  },
  onConfirmSpace: function () {
    if (this.data.spaceList.length === 0) {
      wx.showToast({ title: '请至少选择一个空间', icon: 'none' });
      return;
    }
    this.setData({
      space: this.data.spaceList.join('、'),
      showSpacePicker: false
    });
  },
  onSelectStyle: function (e) {
    this.setData({ style: e.currentTarget.dataset.value, showStylePicker: false });
  },
  onSelectReno: function (e) {
    this.setData({ renovationType: e.currentTarget.dataset.value, showRenoPicker: false });
  },

  // ========== 上传图片 ==========
  _uploadPhotos: function () {
    var self = this;
    var localPhotos = this.data.localPhotos;
    // 已经是 cloud:// 的直接复用
    var cloudOnes = [];
    var localOnes = [];
    for (var i = 0; i < localPhotos.length; i++) {
      if (localPhotos[i].indexOf('cloud://') === 0) {
        cloudOnes.push(localPhotos[i]);
      } else {
        localOnes.push(localPhotos[i]);
      }
    }

    if (localOnes.length === 0) {
      return Promise.resolve(cloudOnes);
    }

    var openid = app.globalData.openid || 'anonymous';
    var folder = 'square/' + openid + '/' + Date.now();
    var uploadTasks = localOnes.map(function (filePath) {
      var ext = filePath.split('.').pop() || 'jpg';
      var cloudPath = folder + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return wx.cloud.uploadFile({ cloudPath: cloudPath, filePath: filePath })
        .then(function (res) { return res.fileID; });
    });
    return Promise.all(uploadTasks).then(function (newCloudIds) {
      return cloudOnes.concat(newCloudIds);
    });
  },

  // ========== 调用 square 云函数（带超时 + 自动重试） ==========
  // 首次发布常因云函数冷启动超时（默认 3s），这里直接用 wx.cloud.callFunction
  // 传 timeout:20s 绕过默认限制；失败自动重试一次（云函数已热启动必成功）
  _callSquareWithRetry: function (payload) {
    var attempt = 0;
    var maxRetry = 1;

    function callOnce() {
      return new Promise(function (resolve, reject) {
        wx.cloud.callFunction({
          name: 'square',
          data: payload,
          timeout: 20000,
          success: function (res) {
            if (res && res.result) {
              resolve(res.result);
            } else {
              reject({ errMsg: '云函数返回为空' });
            }
          },
          fail: function (err) {
            console.error('[case-publish] square 调用失败 (第' + (attempt + 1) + '次):', err);
            reject(err);
          }
        });
      }).catch(function (err) {
        // 超时类错误才重试（其他错误如参数错误直接抛出）
        var isTimeout = err && err.errMsg && err.errMsg.indexOf('timed out') > -1;
        if (isTimeout && attempt < maxRetry) {
          attempt++;
          console.log('[case-publish] 超时重试第 ' + attempt + ' 次...');
          wx.showLoading({ title: '正在发布...', mask: true });
          // 给云函数一点热启动时间
          return new Promise(function (r) { setTimeout(r, 500); }).then(callOnce);
        }
        throw err;
      });
    }

    return callOnce();
  },

  // ========== 提交发布 ==========
  onSubmit: function () {
    var self = this;
    if (this.data.submitting) return;

    // 表单校验
    if (this.data.localPhotos.length === 0) {
      wx.showToast({ title: '请至少上传 1 张照片', icon: 'none' });
      return;
    }
    if (this.data.localPhotos.length > MAX_PHOTOS) {
      wx.showToast({ title: '最多上传 ' + MAX_PHOTOS + ' 张', icon: 'none' });
      return;
    }
    if (this.data.spaceList.length === 0) {
      wx.showToast({ title: '请选择空间类型', icon: 'none' });
      return;
    }
    if (!this.data.style) {
      wx.showToast({ title: '请选择装修风格', icon: 'none' });
      return;
    }
    if (!this.data.renovationType) {
      wx.showToast({ title: '请选择装修类型', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    var isEdit = this.data.isEditMode;
    wx.showLoading({ title: isEdit ? '保存中...' : '发布中...', mask: true });

    this._uploadPhotos().then(function (cloudIds) {
      var isOfficial = self.data.isOfficialMode;
      var payload = {
        openid: app.globalData.openid,
        photos: cloudIds,
        photos_thumb: cloudIds, // 一期不强制生成缩略图，复用原图
        space: self.data.spaceList.join('、'),
        spaceList: self.data.spaceList,
        coverIndex: Math.min(self.data.coverIndex, cloudIds.length - 1),
        title: (self.data.title || '').trim(),
        style: self.data.style,
        renovationType: self.data.renovationType,
        contentType: self.data.contentType,
        isAnonymous: isOfficial ? false : self.data.isAnonymous,
        hasInspectionRecord: self.data.hasInspectionRecord,
        userNote: self.data.userNote || ''
      };
      // 选填字段
      if (self.data.cost) payload.cost = Number(self.data.cost) || null;
      if (self.data.duration) payload.duration = Number(self.data.duration) || null;
      if (self.data.spaceArea) payload.spaceArea = Number(self.data.spaceArea) || null;
      // 阶段关联
      if (self.data.stageId) {
        payload.stageId = self.data.stageId;
        payload.stageNameSnapshot = self.data.stageName;
      }
      if (self.data.subStageId) {
        payload.subStageId = self.data.subStageId;
        payload.subStageNameSnapshot = self.data.subStageName;
      }

      // 编辑模式：调用 updateCase；新建模式：调用 publishCase/publishOfficialCase
      if (isEdit) {
        payload.action = 'updateCase';
        payload.caseId = self.data.editCaseId;
      } else {
        payload.action = isOfficial ? 'publishOfficialCase' : 'publishCase';
      }

      return self._callSquareWithRetry(payload);
    }).then(function (res) {
      wx.hideLoading();
      self.setData({ submitting: false });
      if (res && res.code === 200) {
        wx.showToast({ title: isEdit ? '保存成功' : '发布成功', icon: 'success' });
        // 标记案例主页需要刷新（onShow 时检查并触发 loadCaseList）
        app.globalData.squareNeedRefresh = true;
        setTimeout(function () { wx.navigateBack(); }, 1000);
      } else {
        wx.showToast({ title: (res && res.message) || (isEdit ? '保存失败' : '发布失败'), icon: 'none', duration: 2500 });
      }
    }).catch(function (err) {
      wx.hideLoading();
      self.setData({ submitting: false });
      console.error('[case-publish] ' + (isEdit ? '保存' : '发布') + '失败:', err);
      // 显示真实错误信息，便于定位（如云函数返回的业务错误或网络异常）
      var errMsg = (err && (err.message || err.errMsg)) || '网络异常';
      // 截断过长的错误信息
      if (errMsg.length > 60) errMsg = errMsg.slice(0, 60);
      wx.showToast({ title: errMsg, icon: 'none', duration: 2500 });
    });
  },

  onCancel: function () {
    wx.navigateBack();
  }
});
