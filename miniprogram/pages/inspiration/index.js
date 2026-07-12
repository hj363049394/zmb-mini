var stagesData = require('../../data/stages.js');

Page({
  data: {
    currentStage: 'all',
    stageOptions: [],
    inspirations: [],
    groupedInspirations: [],
    // V1.14 标签筛选
    currentTag: 'all',
    tagOptions: [],
    // 自定义操作抽屉状态
    actionSheetVisible: false,
    deleteConfirmVisible: false,
    activeActionId: '',
    activeInspiration: null,
    isOwner: true,
    // 找回历史灵感图
    showRecoverEntry: false,
    orphansCount: 0,
    recoverSheetVisible: false,
    recoverLoading: false,
    orphans: [],
    // 认领大图二次确认
    claimConfirmVisible: false,
    claimConfirmItem: null
  },

  onLoad: function() {
    this.initStageOptions();
    this.updateRecoverEntry();
    this.loadInspirations();
  },

  onShow: function() {
    // 同步自定义 TabBar 选中态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    this.updateRecoverEntry();
    this.loadInspirations();
  },

  // 仅云端有未被认领的孤儿记录时才显示"找回"按钮
  // 三重保险防漏显：
  //   1) 云函数查询宽松（_openid 不存在/空串/null 均算孤儿），不会出现"待认领内容被过滤"
  //   2) 查询失败默认显示，点击时再展示"没有可找回"，宁可错显不可漏显
  //   3) 仅本地用户/非云端用户直接隐藏（无云端数据可言）
  updateRecoverEntry: function() {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    var cloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;
    if (!cloudUser) {
      that.setData({ showRecoverEntry: false, orphansCount: 0 });
      return;
    }
    app.callCloudFunction('inspiration', {
      action: 'listOrphans',
      openid: openid
    }).then(function(res) {
      if (that._isUnloaded) return;
      var count = (res && res.code === 200 && res.data) ? res.data.length : 0;
      that.setData({ orphansCount: count, showRecoverEntry: count > 0 });
    }).catch(function(err) {
      if (that._isUnloaded) return;
      console.log('查询孤儿记录失败', err);
      // 兜底：查询失败默认显示，点击时再看到"没有可找回"
      that.setData({ orphansCount: 0, showRecoverEntry: true });
    });
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  initStageOptions: function() {
    // 根据装修类型动态获取阶段配置（按子阶段粒度筛选，含 id 用于双写匹配）
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);
    var options = [{ id: 'all', name: '全部阶段' }];
    for (var i = 0; i < stages.length; i++) {
      var subs = stages[i].sub_stages;
      for (var j = 0; j < subs.length; j++) {
        options.push({ id: subs[j].id, name: subs[j].name });
      }
    }
    this.setData({ stageOptions: options });
  },

  loadInspirations: function() {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

    // login 异步完成后再次更新入口显示
    that.updateRecoverEntry();

    // 先立即显示本地数据，避免云端加载期间空白
    that.loadLocalInspirations();

    if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      // 收集本地记录的 _id，用于精准认领自己的孤儿记录
      var localSaved = wx.getStorageSync(typePrefix + '_inspirations');
      var localList = [];
      if (localSaved) {
        try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
      }
      var localIds = [];
      for (var k = 0; k < localList.length; k++) {
        if (localList[k]._id) localIds.push(localList[k]._id);
      }

      // 注意：已移除 unclaimNonLocal 调用
      // 该逻辑会误清多端新增记录的 _openid（A 端新增，B 端 localIds 不含该 _id，导致 _openid 被清空变孤儿）
      // 历史误认领问题已通过 list 内置的 localIds 精准认领 + claimMine 手动认领解决

      app.callCloudFunction('inspiration', {
        action: 'list',
        openid: openid,
        localIds: localIds
      }).then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.code === 200 && res.data) {
          var cloudList = res.data.map(function(item) {
            item.id = item._id;
            return item;
          });

          // 合并：云端全量为主，本地独有项追加，本地较新项覆盖云端对应项
          // 解决编辑保存后云端 update 异步未完成，list 返回旧数据覆盖本地 tags 等新字段的问题
          var localSaved = wx.getStorageSync(typePrefix + '_inspirations');
          var localList = [];
          if (localSaved) {
            try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
          }

          var mergedList = cloudList.slice();
          var cloudMap = {};
          for (var i = 0; i < cloudList.length; i++) {
            if (cloudList[i]._id) cloudMap[cloudList[i]._id] = i;
          }

          for (var j = 0; j < localList.length; j++) {
            var localItem = localList[j];
            // 退出家庭组后清理：跳过属于其他用户的记录（家庭组期间缓存的家人数据）
            if (localItem._openid && localItem._openid !== openid) continue;
            if (!localItem._id) {
              // 本地新增未同步，直接追加
              mergedList.push(localItem);
              continue;
            }
            var cloudIdx = cloudMap[localItem._id];
            if (cloudIdx === undefined) {
              // 本地有 _id 但云端没有，保留本地（可能是云端删除未同步，保守保留）
              mergedList.push(localItem);
              continue;
            }
            // 云端和本地都有：本地 updateTime 更新则用本地覆盖云端
            // 场景：编辑保存后本地 updateTime=now，云端 update 未完成时云端 updateTime 较旧
            var cloudItem = mergedList[cloudIdx];
            var localTime = localItem.updateTime || localItem.createTime || 0;
            var cloudTime = cloudItem.updateTime || cloudItem.createTime || 0;
            if (localTime > cloudTime) {
              mergedList[cloudIdx] = localItem;
            }
          }

          // 按 createTime 降序
          mergedList.sort(function(a, b) {
            var ta = a.createTime || 0;
            var tb = b.createTime || 0;
            return tb - ta;
          });

          that.setData({ inspirations: mergedList });
          that.groupByStage();
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(mergedList));

          // 批量上传本地离线记录（无 _id 的历史数据），保留原始 createTime
          that.uploadLocalOnlyInspirations();
        }
      }).catch(function(err) {
        if (that._isUnloaded) return;
        console.log('云端加载灵感图失败，使用本地数据', err);
      });
    }
  },

  loadLocalInspirations: function() {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var openid = getApp().globalData.openid;
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
    var list = [];
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {
        list = [];
      }
    }
    // 过滤掉属于其他用户的记录（退出家庭组后本地缓存可能残留家人数据）
    if (openid && openid !== 'local_dev_user') {
      list = list.filter(function(item) {
        return !item._openid || item._openid === openid;
      });
    }
    this.setData({ inspirations: list });
    this.groupByStage();
  },

  // 批量上传本地离线灵感图（无 _id 的历史记录）到云端
  // 解决升级用户本地积累的离线记录无法通过编辑同步的问题
  // 安全性：走 add 云函数，写入 _openid，不会变成孤儿，不影响认领功能
  // 幂等性：有 _id 的不重复上传；_uploadingLocalOnly 标志防并发
  uploadLocalOnlyInspirations: function() {
    var that = this;
    if (this._uploadingLocalOnly) return;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) return;

    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var saved = wx.getStorageSync(typePrefix + '_inspirations');
    var list = [];
    if (saved) {
      try { list = JSON.parse(saved); } catch (e) { list = []; }
    }

    // 收集无 _id 的本地记录
    var pending = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i]._id) pending.push(list[i]);
    }
    if (pending.length === 0) return;

    this._uploadingLocalOnly = true;
    console.log('[批量上传] 待上传本地灵感图:', pending.length, '条');

    var uploadOne = function(idx) {
      if (idx >= pending.length) {
        that._uploadingLocalOnly = false;
        console.log('[批量上传] 完成');
        return;
      }
      var item = pending[idx];
      app.callCloudFunction('inspiration', {
        action: 'add',
        openid: openid,
        data: {
          stage: item.stage || '',
          stage_id: item.stage_id || '',
          sub_stage_id: item.sub_stage_id || item.stage || '',
          stageName: item.stageName || '',
          images: item.images || [],
          note: item.note || '',
          source: item.source || '',
          tags: Array.isArray(item.tags) ? item.tags : [],
          createTime: item.createTime || Date.now()
        }
      }).then(function(res) {
        if (res && res.code === 200 && res.data && res.data._id) {
          // 回填 _id 到本地记录，保证后续编辑/删除能匹配云端
          var curSaved = wx.getStorageSync(typePrefix + '_inspirations');
          var curList = [];
          if (curSaved) { try { curList = JSON.parse(curSaved); } catch (e) { curList = []; } }
          for (var j = 0; j < curList.length; j++) {
            if (curList[j].id === item.id && !curList[j]._id) {
              curList[j]._id = res.data._id;
              break;
            }
          }
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(curList));
        }
        uploadOne(idx + 1);
      }).catch(function(err) {
        console.log('[批量上传] 单条失败', err);
        uploadOne(idx + 1);
      });
    };
    uploadOne(0);
  },

  groupByStage: function() {
    var items = this.data.inspirations;
    var currentStage = this.data.currentStage;
    var currentTag = this.data.currentTag;

    // V1.14：先构建全量标签选项（基于阶段筛选后的全量数据，统计标签数量）
    var stageFiltered = items;
    if (currentStage !== 'all') {
      stageFiltered = items.filter(function(item) {
        var rSubId = item.sub_stage_id || item.stage || '';
        return rSubId === currentStage;
      });
    }
    // 统计标签出现次数
    var tagCount = {};
    var tagOrder = [];
    for (var t = 0; t < stageFiltered.length; t++) {
      var tags = stageFiltered[t].tags;
      if (!Array.isArray(tags)) continue;
      for (var u = 0; u < tags.length; u++) {
        var tn = String(tags[u]).trim();
        if (!tn) continue;
        if (tagCount[tn] === undefined) {
          tagCount[tn] = 0;
          tagOrder.push(tn);
        }
        tagCount[tn]++;
      }
    }
    var tagOptions = [{ id: 'all', name: '全部', count: stageFiltered.length }];
    for (var v = 0; v < tagOrder.length; v++) {
      tagOptions.push({ id: tagOrder[v], name: tagOrder[v], count: tagCount[tagOrder[v]] });
    }
    // 若当前选中的标签在新筛选结果中不存在，重置为 all
    if (currentTag !== 'all' && tagCount[currentTag] === undefined) {
      currentTag = 'all';
    }

    // 阶段筛选（已在 stageFiltered 完成）
    items = stageFiltered;

    // 标签筛选（AND 逻辑：阶段 AND 标签）
    if (currentTag !== 'all') {
      items = items.filter(function(item) {
        if (!Array.isArray(item.tags)) return false;
        for (var w = 0; w < item.tags.length; w++) {
          if (String(item.tags[w]).trim() === currentTag) return true;
        }
        return false;
      });
    }

    // 按子阶段名分组：优先通过 sub_stage_id 反查当前名（保证改名后显示一致），fallback 到旧 stageName
    var groups = {};
    var groupOrder = [];
    for (var i = 0; i < items.length; i++) {
      var subId = items[i].sub_stage_id || items[i].stage || '';
      var groupName = '';
      if (subId) {
        groupName = stagesData.resolveNameById(subId) || '';
      }
      if (!groupName) {
        groupName = items[i].stageName || '未分类';
      }
      if (!groups[groupName]) {
        groups[groupName] = [];
        groupOrder.push(groupName);
      }
      groups[groupName].push(items[i]);
    }

    // 按首次出现顺序输出分组
    var grouped = [];
    for (var k = 0; k < groupOrder.length; k++) {
      grouped.push({ name: groupOrder[k], items: groups[groupOrder[k]] });
    }

    this.setData({ groupedInspirations: grouped, tagOptions: tagOptions, currentTag: currentTag });
  },

  switchStage: function(e) {
    var stage = e.currentTarget.dataset.stage;
    this.setData({ currentStage: stage });
    this.groupByStage();
  },

  // V1.14：切换标签筛选
  switchTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    this.setData({ currentTag: tag });
    this.groupByStage();
  },

  addInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/add' });
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    var urls = e.currentTarget.dataset.urls;
    wx.previewImage({ current: url, urls: urls });
  },

  // 点击灵感图卡片：跳转详情页
  onTapInspiration: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    // 长按唤起抽屉时会先触发 longpress，bindtap 会被小程序自动忽略，无需特殊处理
    wx.navigateTo({ url: '/pages/inspiration/detail?id=' + id });
  },

  // 长按灵感图：唤起自定义操作抽屉（替代 wx.showActionSheet）
  onLongPressInspiration: function(e) {
    var id = e.currentTarget.dataset.id;
    var record = null;
    for (var i = 0; i < this.data.inspirations.length; i++) {
      if (this.data.inspirations[i].id === id) {
        record = this.data.inspirations[i];
        break;
      }
    }
    if (!record) return;
    var openid = getApp().globalData.openid;
    var isOwner = !record._openid || record._openid === openid || openid === 'local_dev_user';
    this.setData({
      actionSheetVisible: true,
      deleteConfirmVisible: false,
      activeActionId: id,
      activeInspiration: record,
      isOwner: isOwner
    });
  },

  // 阻止抽屉内滚动穿透
  noop: function() {},

  // 关闭操作抽屉
  closeActionSheet: function() {
    this.setData({
      actionSheetVisible: false,
      deleteConfirmVisible: false,
      activeActionId: ''
    });
  },

  // 点击编辑
  onTapEdit: function() {
    var id = this.data.activeActionId;
    this.setData({
      actionSheetVisible: false,
      activeActionId: ''
    });
    wx.navigateTo({ url: '/pages/inspiration/add?id=' + id });
  },

  // 点击删除：切到二次确认抽屉
  onTapDelete: function() {
    this.setData({ deleteConfirmVisible: true });
  },

  // 二次确认返回主操作抽屉
  backToActionSheet: function() {
    this.setData({ deleteConfirmVisible: false });
  },

  // 确认删除
  confirmDelete: function() {
    var id = this.data.activeActionId;
    this.setData({
      actionSheetVisible: false,
      deleteConfirmVisible: false,
      activeActionId: ''
    });
    this.deleteInspiration(id);
  },

  // 释放认领：把不是自己的灵感图 _openid 清空，变回孤儿供原作者找回
  onTapRelease: function() {
    var that = this;
    var id = this.data.activeActionId;
    var isOwner = this.data.isOwner;
    var content = isOwner
      ? '确认这张灵感图不是你上传的？释放后将变回待认领状态，原作者可通过"找回"功能认领。'
      : '这是家庭成员的灵感图，如果确认不是你的，释放后将变回待认领状态，可在"找回"中重新认领。';
    wx.showModal({
      title: '释放认领',
      content: content,
      confirmText: '释放',
      confirmColor: '#ff6b35',
      success: function(res) {
        if (!res.confirm) return;
        that.setData({ actionSheetVisible: false, activeActionId: '' });
        that.releaseInspiration(id);
      }
    });
  },

  releaseInspiration: function(id) {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user') {
      wx.showToast({ title: '需登录后使用', icon: 'none' });
      return;
    }
    app.callCloudFunction('inspiration', {
      action: 'releaseClaim',
      id: id,
      openid: openid
    }).then(function(r) {
      if (r && r.code === 200) {
        // 从列表移除
        var list = that.data.inspirations.filter(function(item) { return item.id !== id; });
        var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
        wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
        that.setData({ inspirations: list });
        that.groupByStage();
        wx.showToast({ title: '已释放', icon: 'success' });
        // 更新找回入口（现在有孤儿了，应重新显示）
        that.updateRecoverEntry();
      } else if (r && r.code === 404) {
        // 记录在云端不存在（本地残留），直接从本地清理
        var list = that.data.inspirations.filter(function(item) { return item.id !== id; });
        var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
        wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
        that.setData({ inspirations: list });
        that.groupByStage();
        wx.showToast({ title: '记录已不存在，已清理', icon: 'none' });
      } else {
        wx.showToast({ title: (r && r.message) || '操作失败', icon: 'none' });
      }
    }).catch(function(err) {
      console.log('释放认领失败', err);
      wx.showToast({ title: '操作失败', icon: 'none' });
    });
  },

  deleteInspiration: function(id) {
    var that = this;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var app = getApp();
    var openid = app.globalData.openid;
    var isCloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;

    // 找到待删除项，获取其云端 _id（如果有）
    var targetItem = null;
    for (var i = 0; i < that.data.inspirations.length; i++) {
      if (that.data.inspirations[i].id === id) {
        targetItem = that.data.inspirations[i];
        break;
      }
    }
    var cloudId = targetItem && targetItem._id ? targetItem._id : id;

    // 1. 本地立即更新（乐观删除）
    var list = that.data.inspirations.filter(function(item) {
      return item.id !== id;
    });
    wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
    that.setData({ inspirations: list });
    that.groupByStage();
    wx.showToast({ title: '已删除', icon: 'success' });

    // 2. 云端删除（失败时仅打日志，不回滚本地避免体验混乱；
    //    下次进入页面 loadInspirations 会重新从云端拉取，已删的本地项不会重复出现）
    if (isCloudUser) {
      app.callCloudFunction('inspiration', {
        action: 'delete',
        id: cloudId
      }).then(function(r) {
        if (!r || r.code !== 200) {
          console.log('云端删除失败', r);
        }
      }).catch(function(err) {
        console.log('云端删除失败', err);
      });
    }
  },

  // ========== 找回历史灵感图 ==========

  // 加载孤儿记录
  loadOrphans: function() {
    var that = this;
    var app = getApp();
    var openid = app.globalData.openid;
    if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
      wx.showToast({ title: '需要登录后使用', icon: 'none' });
      return;
    }
    that.setData({ recoverSheetVisible: true, recoverLoading: true, orphans: [] });
    app.callCloudFunction('inspiration', {
      action: 'listOrphans',
      openid: openid
    }).then(function(res) {
      if (that._isUnloaded) return;
      var list = (res && res.code === 200 && res.data) ? res.data : [];
      // 同步更新按钮显示状态：弹窗里看到的就是最新数据，归零则隐藏找回按钮
      that.setData({
        orphans: list,
        recoverLoading: false,
        orphansCount: list.length,
        showRecoverEntry: list.length > 0
      });
    }).catch(function(err) {
      if (that._isUnloaded) return;
      console.log('加载孤儿记录失败', err);
      that.setData({ recoverLoading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    });
  },

  // 关闭找回弹窗
  closeRecoverSheet: function() {
    this.setData({ recoverSheetVisible: false });
  },

  // 两个独立 FAB 按钮：添加（常驻）/ 找回（仅有孤儿时显示）
  onFabAdd: function() {
    this.addInspiration();
  },

  onFabRecover: function() {
    this.loadOrphans();
  },

  // 点击认领按钮：打开大图二次确认弹窗
  claimOneOrphan: function(e) {
    var id = e.currentTarget.dataset.id;
    var item = null;
    for (var i = 0; i < this.data.orphans.length; i++) {
      if (this.data.orphans[i]._id === id) {
        item = this.data.orphans[i];
        break;
      }
    }
    if (!item) return;
    this.setData({
      claimConfirmVisible: true,
      claimConfirmItem: item
    });
  },

  // 关闭大图二次确认弹窗
  closeClaimConfirm: function() {
    this.setData({
      claimConfirmVisible: false,
      claimConfirmItem: null
    });
  },

  // 确认认领
  confirmClaimOrphan: function() {
    var that = this;
    var item = that.data.claimConfirmItem;
    if (!item) return;
    var id = item._id;
    var app = getApp();
    var openid = app.globalData.openid;

    // 关闭确认弹窗
    that.setData({ claimConfirmVisible: false, claimConfirmItem: null });

    // UI 先标记为已认领
    var orphans = that.data.orphans.map(function(it) {
      if (it._id === id) it._claimed = true;
      return it;
    });
    that.setData({ orphans: orphans });

    app.callCloudFunction('inspiration', {
      action: 'claimOne',
      id: id,
      openid: openid
    }).then(function(res) {
      if (res && res.code === 200 && res.data) {
        wx.showToast({ title: '已认领', icon: 'success' });
        // 直接把认领的记录合并到列表，不依赖 list 重新查询
        var claimedRecord = res.data;
        claimedRecord.id = claimedRecord._id;
        var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
        var saved = wx.getStorageSync(typePrefix + '_inspirations');
        var list = [];
        if (saved) {
          try { list = JSON.parse(saved); } catch (e) { list = []; }
        }
        // 去重：避免重复添加
        var exists = false;
        for (var i = 0; i < list.length; i++) {
          if (list[i]._id === claimedRecord._id) { exists = true; break; }
        }
        if (!exists) {
          list.unshift(claimedRecord);
          list.sort(function(a, b) {
            var ta = a.createTime || 0;
            var tb = b.createTime || 0;
            return tb - ta;
          });
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
          that.setData({ inspirations: list });
          that.groupByStage();
        }
        // 从孤儿列表移除已认领的
        var newOrphans = that.data.orphans.filter(function(it) {
          return it._id !== id;
        });
        // 同步更新 orphansCount 和按钮显示状态：归零后找回按钮自动隐藏
        that.setData({
          orphans: newOrphans,
          orphansCount: newOrphans.length,
          showRecoverEntry: newOrphans.length > 0
        });
      } else {
        wx.showToast({ title: (res && res.message) || '认领失败', icon: 'none' });
        // 回滚 UI
        var rollback = that.data.orphans.map(function(it) {
          if (it._id === id) it._claimed = false;
          return it;
        });
        that.setData({ orphans: rollback });
      }
    }).catch(function(err) {
      console.log('认领失败', err);
      wx.showToast({ title: '认领失败', icon: 'none' });
      var rollback = that.data.orphans.map(function(it) {
        if (it._id === id) it._claimed = false;
        return it;
      });
      that.setData({ orphans: rollback });
    });
  },

  // 分享功能已暂时关闭
  onShareAppMessage: function() {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      path: '/pages/inspiration/index'
    };
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    return {
      title: '我在用「装明白」收集装修灵感图，一起装个家',
      query: ''
    };
  }
});
