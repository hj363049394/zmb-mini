var stagesData = require('../../data/stages.js');

// V1.14 灵感图标签推荐数据 — 按子阶段 id 预设常用标签（内联以规避新建文件打包问题）
var TAG_SUGGESTIONS = {
  sub_yf: ['验房要点', '户型分析', '采光通风', '承重墙', '层高'],
  sub_sj: ['户型改造', '动线设计', '收纳规划', '风格定位', '色彩搭配'],
  sub_wyb: ['物业规定', '装修许可', '垃圾清运'],
  sub_cj: ['拆改方案', '砌墙位置', '门洞调整', '垃圾清运'],
  sub_sd: ['管线布局', '开关插座', '灯具选择', '水管走线', '强弱电', '网络布线'],
  sub_fc: ['封窗方案', '断桥铝', '隔音', '阳台改造'],
  sub_fs: ['防水工艺', '闭水试验', '卫生间防水', '厨房防水'],
  sub_blg: ['隔音包管', '瓷砖包管', '红砖包管'],
  sub_wg: ['瓷砖选择', '铺贴方式', '对缝工艺', '阳角处理', '地漏安装'],
  sub_cts: ['窗台石', '门槛石', '材质选择'],
  sub_mf: ['美缝颜色', '环氧彩砂', '美缝时机'],
  sub_mg: ['吊顶设计', '石膏板', '窗帘盒', '龙骨', '定制柜'],
  sub_yq: ['乳胶漆', '墙面色彩', '腻子工艺', '墙布', '艺术漆'],
  sub_za: ['厨房橱柜', '卫生间洁具', '门窗安装', '卫浴五金'],
  sub_diban: ['地板选择', '铺装方式', '踢脚线', '地砖'],
  sub_deng: ['主灯', '筒灯射灯', '灯带', '开关面板'],
  sub_closet: ['衣柜', '书柜', '鞋柜', '收纳定制'],
  sub_rz: ['家具', '窗帘', '地毯', '装饰画', '绿植', '软装搭配'],
  sub_cj2: ['拆旧方案', '保护措施', '垃圾清运'],
  sub_hc: ['换窗', '阳台改造', '隔音'],
  sub_qm: ['墙面铲除', '基层处理'],
  _default: ['色彩搭配', '收纳规划', '风格定位', '材质选择', '工艺细节']
};
var MAX_TAGS = 5;
function getTagsBySubStage(subStageId) {
  if (!subStageId) return TAG_SUGGESTIONS._default.slice();
  var tags = TAG_SUGGESTIONS[subStageId];
  if (tags && tags.length) return tags.slice();
  return TAG_SUGGESTIONS._default.slice();
}

Page({
  data: {
    // 模式：'add' 新增 | 'edit' 编辑
    mode: 'add',
    editId: '',           // 编辑模式下的记录 id（_id 或本地 id）
    pageTitle: '添加灵感图',
    submitText: '保存',

    stageOptions: [],
    stageIndex: 0,
    stage: '',
    stageName: '',
    stageId: '',
    subStageId: '',
    images: [],
    note: '',
    sourceOptions: ['小红书', '抖音', '朋友推荐', '装修群', '其他'],
    sourceIndex: -1,
    source: '',
    // V1.14：标签功能
    tags: [],
    tagInput: '',
    suggestedTags: [],
    maxTags: MAX_TAGS,
    saving: false
  },

  onLoad: function(options) {
    this.initStageOptions();
    // 编辑模式：URL 带 id 参数
    if (options && options.id) {
      this.setData({
        mode: 'edit',
        editId: options.id,
        pageTitle: '编辑灵感图',
        submitText: '保存修改'
      });
      wx.setNavigationBarTitle({ title: '编辑灵感图' });
      this.loadRecord(options.id);
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  initStageOptions: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var options = [];
    for (var i = 0; i < stages.length; i++) {
      var subs = stages[i].sub_stages;
      for (var j = 0; j < subs.length; j++) {
        options.push({ id: subs[j].id, name: subs[j].name, stageId: stages[i].id });
      }
    }
    // V1.14：初始化默认推荐标签（基于首个子阶段）
    var defaultSuggestions = options.length > 0 ? getTagsBySubStage(options[0].id) : getTagsBySubStage('');
    this.setData({ stageOptions: options, suggestedTags: defaultSuggestions });
  },

  // 加载待编辑记录（优先本地查找，缺失走云函数 detail）
  loadRecord: function(id) {
    var self = this;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
    var list = [];
    if (saved) {
      try { list = JSON.parse(saved); } catch (e) { list = []; }
    }

    var record = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i]._id === id || list[i].id === id) {
        record = list[i];
        break;
      }
    }

    if (record) {
      this.fillForm(record);
      return;
    }

    // 本地未找到，从云端加载
    var app = getApp();
    if (app.globalData.openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('inspiration', {
        action: 'detail',
        id: id,
        openid: app.globalData.openid
      }).then(function(res) {
        if (self._isUnloaded) return;
        if (res.code === 200 && res.data) {
          self.fillForm(res.data);
        } else {
          wx.showToast({ title: '记录不存在', icon: 'none' });
        }
      }).catch(function(err) {
        console.error('加载灵感图失败:', err);
        wx.showToast({ title: '加载失败', icon: 'none' });
      });
    }
  },

  // 回填表单：通过 sub_stage_id 或 stage（旧 sub_stage_id）在 stageOptions 中反查 index
  fillForm: function(record) {
    var options = this.data.stageOptions;
    var targetIdx = 0;
    var subId = record.sub_stage_id || record.stage || '';
    for (var i = 0; i < options.length; i++) {
      if (options[i].id === subId) {
        targetIdx = i;
        break;
      }
      // 兼容历史名：通过 stageName 反查
      if (record.stageName && options[i].name === record.stageName) {
        targetIdx = i;
      }
    }
    var matched = options[targetIdx];
    // source 回填
    var srcIdx = -1;
    if (record.source) {
      for (var j = 0; j < this.data.sourceOptions.length; j++) {
        if (this.data.sourceOptions[j] === record.source) {
          srcIdx = j;
          break;
        }
      }
    }
    this.setData({
      stageIndex: targetIdx,
      stage: matched.id,
      stageName: matched.name,
      stageId: matched.stageId || '',
      subStageId: matched.id || '',
      images: record.images ? record.images.slice() : [],
      note: record.note || '',
      sourceIndex: srcIdx,
      source: record.source || '',
      tags: Array.isArray(record.tags) ? record.tags.slice() : [],
      suggestedTags: getTagsBySubStage(matched.id)
    });
  },

  bindStageChange: function(e) {
    var idx = e.detail.value;
    var stage = this.data.stageOptions[idx];
    this.setData({
      stageIndex: idx,
      stage: stage.id,
      stageName: stage.name,
      stageId: stage.stageId || '',
      subStageId: stage.id || '',
      suggestedTags: getTagsBySubStage(stage.id)
    });
  },

  bindSourceChange: function(e) {
    var idx = e.detail.value;
    this.setData({
      sourceIndex: idx,
      source: this.data.sourceOptions[idx]
    });
  },

  bindNoteInput: function(e) {
    this.setData({ note: e.detail.value });
  },

  // ========== V1.14 标签功能 ==========
  bindTagInput: function(e) {
    this.setData({ tagInput: e.detail.value });
  },

  // 确认添加标签（输入框回车或点击推荐）
  addTag: function(e) {
    var tag = (e.currentTarget && e.currentTarget.dataset.tag) || this.data.tagInput;
    tag = String(tag || '').trim();
    if (!tag) return;
    var tags = this.data.tags.slice();
    // 去重
    for (var i = 0; i < tags.length; i++) {
      if (tags[i] === tag) {
        this.setData({ tagInput: '' });
        return;
      }
    }
    if (tags.length >= this.data.maxTags) {
      wx.showToast({ title: '最多' + this.data.maxTags + '个标签', icon: 'none' });
      return;
    }
    tags.push(tag);
    this.setData({ tags: tags, tagInput: '' });
  },

  // 移除标签
  removeTag: function(e) {
    var idx = e.currentTarget.dataset.index;
    var tags = this.data.tags.slice();
    tags.splice(idx, 1);
    this.setData({ tags: tags });
  },

  chooseImage: function() {
    var that = this;
    var remaining = 9 - that.data.images.length;
    if (remaining <= 0) {
      wx.showToast({ title: '最多上传9张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        var newImages = [];
        for (var i = 0; i < res.tempFiles.length; i++) {
          newImages.push(res.tempFiles[i].tempFilePath);
        }
        that.setData({
          images: that.data.images.concat(newImages)
        });
      }
    });
  },

  deleteImage: function(e) {
    var idx = e.currentTarget.dataset.index;
    var images = this.data.images;
    images.splice(idx, 1);
    this.setData({ images: images });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    wx.previewImage({
      current: url,
      urls: this.data.images
    });
  },

  uploadImages: function() {
    var that = this;
    var images = that.data.images;
    var app = getApp();
    var openid = app.globalData.openid;

    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
      return Promise.resolve(images);
    }

    var uploadPromises = images.map(function(filePath, index) {
      return new Promise(function(resolve, reject) {
        // 仅 cloud:// 才是已上传到云存储的 fileID，可跳过上传
        // 注意：微信开发者工具的本地临时文件路径以 'http://tmp/' 开头，不能误判为已上传 URL，
        // 否则会跳过上传导致另一端图片不显示 + <image> 标签把 'tmp' 当域名解析报 ERR_NAME_NOT_RESOLVED
        if (filePath.indexOf('cloud://') === 0) {
          resolve(filePath);
          return;
        }
        var cloudPath = 'inspirations/' + Date.now() + '_' + index + '_' + Math.random().toString(36).substr(2, 9) + '.jpg';
        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: filePath,
          success: function(res) {
            // 校验返回的 fileID 确实是云存储路径，避免静默失败导致另一端图片不显示
            if (res && res.fileID && res.fileID.indexOf('cloud://') === 0) {
              resolve(res.fileID);
            } else {
              reject(new Error('上传成功但 fileID 异常: ' + (res && res.fileID)));
            }
          },
          fail: function(err) {
            reject(err);
          }
        });
      });
    });

    return Promise.all(uploadPromises);
  },

  save: function() {
    var that = this;
    if (that.data.saving) return;
    if (!this.data.stage) {
      wx.showToast({ title: '请选择阶段', icon: 'none' });
      return;
    }
    if (this.data.images.length === 0) {
      wx.showToast({ title: '请上传至少1张图片', icon: 'none' });
      return;
    }

    that.setData({ saving: true });

    // 文字内容安全检测（note 备注，防止违规文字入库）
    var app = getApp();
    var openid = app.globalData.openid || '';
    var textCheckPromise;
    if (openid && openid !== 'local_dev_user' && that.data.note && that.data.note.trim()) {
      textCheckPromise = app.callCloudFunction('contentCheck', {
        action: 'checkText',
        content: that.data.note,
        scene: 2,
        openid: openid
      });
    } else {
      textCheckPromise = Promise.resolve({ code: 0 });
    }

    textCheckPromise.then(function(checkResult) {
      if (that._isUnloaded) return Promise.reject('__UNLOADED__');
      if (checkResult && checkResult.code === 1) {
        that.setData({ saving: false });
        wx.showModal({
          title: '内容审核未通过',
          content: checkResult.msg || '文字备注包含违规信息，请修改后重新发布',
          showCancel: false
        });
        return Promise.reject('__CONTENT_CHECK_FAILED__');
      }
      return that.uploadImages();
    }).then(function(cloudImages) {
      if (that._isUnloaded) return;
      console.log('灵感图上传完成，图片数：', cloudImages.length, cloudImages);
      // 图片内容安全检测（公开场景必接）
      return getApp().checkImagesContent(cloudImages).then(function(passed) {
        if (that._isUnloaded) return;
        if (!passed) {
          that.setData({ saving: false });
          wx.showModal({
            title: '内容审核未通过',
            content: '图片包含违规信息，请更换后重新上传',
            showCancel: false
          });
          return Promise.reject('__CONTENT_CHECK_FAILED__');
        }
        return cloudImages;
      });
    }).then(function(cloudImages) {
      if (that._isUnloaded) return;

      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
      var newInsp = {
        stage: that.data.stage,
        stage_id: that.data.stageId || '',
        sub_stage_id: that.data.subStageId || that.data.stage || '',
        stageName: that.data.stageName,
        images: cloudImages,
        note: that.data.note,
        source: that.data.source,
        tags: that.data.tags.slice()
      };

      // 编辑模式：更新本地 + 云端
      if (that.data.mode === 'edit') {
        var savedEdit = wx.getStorageSync(typePrefix + '_inspirations');
        var editList = [];
        if (savedEdit) {
          try { editList = JSON.parse(savedEdit); } catch (e) { editList = []; }
        }
        var editId = that.data.editId;
        for (var i = 0; i < editList.length; i++) {
          if (editList[i]._id === editId || editList[i].id === editId) {
            editList[i].stage = newInsp.stage;
            editList[i].stage_id = newInsp.stage_id;
            editList[i].sub_stage_id = newInsp.sub_stage_id;
            editList[i].stageName = newInsp.stageName;
            editList[i].images = cloudImages;
            editList[i].note = newInsp.note;
            editList[i].source = newInsp.source;
            editList[i].tags = newInsp.tags;
            editList[i].updateTime = Date.now();
            break;
          }
        }
        wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(editList));

        that.setData({ saving: false });
        wx.showToast({ title: '修改成功', icon: 'success' });
        setTimeout(function() { wx.navigateBack(); }, 1000);

        // 异步更新云端
        var appEdit = getApp();
        var openidEdit = appEdit.globalData.openid;
        if (openidEdit && openidEdit !== 'local_dev_user' && appEdit.globalData.cloudAvailable !== false) {
          appEdit.callCloudFunction('inspiration', {
            action: 'update',
            id: editId,
            openid: openidEdit,
            data: {
              stage: newInsp.stage,
              stage_id: newInsp.stage_id,
              sub_stage_id: newInsp.sub_stage_id,
              stageName: newInsp.stageName,
              images: newInsp.images,
              note: newInsp.note,
              source: newInsp.source,
              tags: newInsp.tags
            }
          }).then(function(res) {
            console.log('灵感图云端更新成功', res);
          }).catch(function(err) {
            console.log('灵感图云端更新失败', err);
          });
        }
        return;
      }

      // 新增模式
      newInsp.id = 'insp_' + Date.now();
      newInsp.createTime = Date.now();

      // 先写本地（乐观保存，保证用户立即看到结果）
      var saved = wx.getStorageSync(typePrefix + '_inspirations');
      var list = [];
      if (saved) {
        try { list = JSON.parse(saved); } catch (e) { list = []; }
      }
      list.unshift(newInsp);
      wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
      getApp().pushAllToCloud();

      that.setData({ saving: false });
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(function() { wx.navigateBack(); }, 1000);

      // 异步同步到云端（失败不影响本地保存结果，仅打日志）
      var app = getApp();
      var openid = app.globalData.openid;
      if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
        app.callCloudFunction('inspiration', {
          action: 'add',
          openid: openid,
          data: {
            stage: newInsp.stage,
            stage_id: newInsp.stage_id,
            sub_stage_id: newInsp.sub_stage_id,
            stageName: newInsp.stageName,
            images: newInsp.images,
            note: newInsp.note,
            source: newInsp.source,
            tags: newInsp.tags
          }
        }).then(function(res) {
          console.log('灵感图已同步到云端', res);
          // 用云端 _id 回填本地记录，保证删除时能匹配云端记录（防重复 + 防删不掉）
          if (res && res.code === 200 && res.data && res.data._id) {
            var savedInsps = wx.getStorageSync(typePrefix + '_inspirations');
            var inspList = [];
            if (savedInsps) {
              try { inspList = JSON.parse(savedInsps); } catch (e) { inspList = []; }
            }
            for (var i = 0; i < inspList.length; i++) {
              if (inspList[i].id === newInsp.id) {
                inspList[i]._id = res.data._id;
                break;
              }
            }
            wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(inspList));
          }
        }).catch(function(err) {
          console.log('灵感图同步失败', err);
        });
      }
    }).catch(function(err) {
      if (that._isUnloaded) return;
      if (err === '__CONTENT_CHECK_FAILED__') return;
      console.error('图片上传/审核失败', err);
      that.setData({ saving: false });
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    });
  }
});
