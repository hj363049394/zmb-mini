var stagesData = require('../../data/stages.js');

/**
 * 灵感图视图组件
 *
 * 从 pages/inspiration/index 提取，可在灵感广场 Tab 和独立灵感页复用。
 * 父页面需在 onShow 时调用 this.selectComponent('#inspirationView').onPageShow()
 * 以触发数据刷新（替代原 Page.onShow 生命周期）。
 */
Component({
  // 父页面传入的可见性控制（用于多 Tab 内嵌场景，控制 fixed 元素渲染）
  // 独立页面使用时默认 true，无需传入
  properties: {
    pageVisible: {
      type: Boolean,
      value: true
    }
  },

  data: {
    currentStage: 'all',
    stageOptions: [],
    inspirations: [],
    groupedInspirations: [],
    currentTag: 'all',
    tagOptions: [],
    actionSheetVisible: false,
    deleteConfirmVisible: false,
    activeActionId: '',
    activeInspiration: null,
    isOwner: true,
    showRecoverEntry: false,
    orphansCount: 0,
    recoverSheetVisible: false,
    recoverLoading: false,
    orphans: [],
    claimConfirmVisible: false,
    claimConfirmItem: null,
    // V2.5.2 我的发布（屋主感知新评论）
    myPublishedCases: [],
    myPublishedTotalUnread: 0,
    showMyPublish: false,
    // V2.5.3 子 Tab：publish=我的发布 / mine=我的灵感
    activeSubTab: 'publish'
  },

  lifetimes: {
    attached: function () {
      this._isUnloaded = false;
      this.initStageOptions();
      this.updateRecoverEntry();
      this.loadInspirations();
      this.loadMyPublished();
      this.applyPendingSubTab();
    },
    detached: function () {
      this._isUnloaded = true;
    }
  },

  methods: {
    // 父页面 onShow 时调用，替代原 Page.onShow
    onPageShow: function () {
      this.updateRecoverEntry();
      this.loadInspirations();
      this.loadMyPublished();
      this.applyPendingSubTab();
    },

    // V2.5.4 消费外部跳转信号（「我的」页我的评论入口 → 我的发布子 Tab），幂等，消费后清空
    applyPendingSubTab: function () {
      var app = getApp();
      var pending = (app && app.globalData && app.globalData.pendingSquareSubTab) || '';
      if (pending && pending !== this.data.activeSubTab) {
        this.setData({ activeSubTab: pending });
      }
      if (app && app.globalData) app.globalData.pendingSquareSubTab = '';
    },

    // V2.5.2 加载"我的发布"（含未读评论数，用于角标/汇总红点）
    loadMyPublished: function () {
      var that = this;
      var app = getApp();
      var openid = app.globalData.openid;
      if (!openid || openid === 'local_dev_user' || app.globalData.cloudAvailable === false) {
        that.setData({ myPublishedCases: [], myPublishedTotalUnread: 0, showMyPublish: false });
        return;
      }
      app.callCloudFunction('square', {
        action: 'listMyPublished',
        openid: openid,
        pageNum: 1,
        // V2.5.4 云函数按最后活跃时间排序后全量返回（个人发布量小）
        pageSize: 100
      }).then(function (res) {
        if (that._isUnloaded) return;
        if (res && res.code === 200 && res.data) {
          var list = res.data.list || [];
          var totalUnread = 0;
          list.forEach(function (c) { totalUnread += (c.unreadCount || 0); });
          that.setData({ myPublishedCases: list, myPublishedTotalUnread: totalUnread, showMyPublish: true });
        } else {
          that.setData({ myPublishedCases: [], myPublishedTotalUnread: 0, showMyPublish: false });
        }
      }).catch(function (err) {
        if (that._isUnloaded) return;
        console.log('[inspiration-view] 加载我的发布失败', err);
        that.setData({ myPublishedCases: [], myPublishedTotalUnread: 0, showMyPublish: false });
      });
    },

    // V2.5.3 子 Tab 切换：我的发布 / 我的灵感
    switchSubTab: function (e) {
      var tab = e.currentTarget.dataset.tab;
      if (tab === this.data.activeSubTab) return;
      this.setData({ activeSubTab: tab });
    },

    // 点击我的发布案例 → 进详情（作者视角）
    onTapMyPublishedCase: function (e) {
      var id = e.currentTarget.dataset.id;
      if (!id) return;
      wx.navigateTo({ url: '/pages/square/case-detail?id=' + id });
    },

    // 空态引导：发布我的第一个案例
    onTapPublishEntry: function () {
      wx.navigateTo({ url: '/pages/square/case-publish' });
    },

    updateRecoverEntry: function () {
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
      }).then(function (res) {
        if (that._isUnloaded) return;
        var count = (res && res.code === 200 && res.data) ? res.data.length : 0;
        that.setData({ orphansCount: count, showRecoverEntry: count > 0 });
      }).catch(function (err) {
        if (that._isUnloaded) return;
        console.log('查询孤儿记录失败', err);
        that.setData({ orphansCount: 0, showRecoverEntry: true });
      });
    },

    initStageOptions: function () {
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

    loadInspirations: function () {
      var that = this;
      var app = getApp();
      var openid = app.globalData.openid;
      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';

      that.updateRecoverEntry();
      that.loadLocalInspirations();

      if (openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
        var localSaved = wx.getStorageSync(typePrefix + '_inspirations');
        var localList = [];
        if (localSaved) {
          try { localList = JSON.parse(localSaved); } catch (e) { localList = []; }
        }
        var localIds = [];
        for (var k = 0; k < localList.length; k++) {
          if (localList[k]._id) localIds.push(localList[k]._id);
        }

        app.callCloudFunction('inspiration', {
          action: 'list',
          openid: openid,
          localIds: localIds
        }).then(function (res) {
          if (that._isUnloaded) return;
          if (res && res.code === 200 && res.data) {
            var cloudList = res.data.map(function (item) {
              item.id = item._id;
              return item;
            });

            var localSaved2 = wx.getStorageSync(typePrefix + '_inspirations');
            var localList2 = [];
            if (localSaved2) {
              try { localList2 = JSON.parse(localSaved2); } catch (e) { localList2 = []; }
            }

            var mergedList = cloudList.slice();
            var cloudMap = {};
            for (var i = 0; i < cloudList.length; i++) {
              if (cloudList[i]._id) cloudMap[cloudList[i]._id] = i;
            }

            for (var j = 0; j < localList2.length; j++) {
              var localItem = localList2[j];
              if (localItem._openid && localItem._openid !== openid) continue;
              if (!localItem._id) {
                mergedList.push(localItem);
                continue;
              }
              var cloudIdx = cloudMap[localItem._id];
              if (cloudIdx === undefined) {
                mergedList.push(localItem);
                continue;
              }
              var cloudItem = mergedList[cloudIdx];
              var localTime = localItem.updateTime || localItem.createTime || 0;
              var cloudTime = cloudItem.updateTime || cloudItem.createTime || 0;
              if (localTime > cloudTime) {
                mergedList[cloudIdx] = localItem;
              }
            }

            mergedList.sort(function (a, b) {
              var ta = a.createTime || 0;
              var tb = b.createTime || 0;
              return tb - ta;
            });

            that.setData({ inspirations: mergedList });
            that.groupByStage();
            wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(mergedList));
            that.uploadLocalOnlyInspirations();
          }
        }).catch(function (err) {
          if (that._isUnloaded) return;
          console.log('云端加载灵感图失败，使用本地数据', err);
        });
      }
    },

    loadLocalInspirations: function () {
      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
      var openid = getApp().globalData.openid;
      var saved = wx.getStorageSync(typePrefix + '_inspirations');
      var list = [];
      if (saved) {
        try { list = JSON.parse(saved); } catch (e) { list = []; }
      }
      if (openid && openid !== 'local_dev_user') {
        list = list.filter(function (item) {
          return !item._openid || item._openid === openid;
        });
      }
      this.setData({ inspirations: list });
      this.groupByStage();
    },

    uploadLocalOnlyInspirations: function () {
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

      var pending = [];
      for (var i = 0; i < list.length; i++) {
        if (!list[i]._id) pending.push(list[i]);
      }
      if (pending.length === 0) return;

      this._uploadingLocalOnly = true;
      console.log('[批量上传] 待上传本地灵感图:', pending.length, '条');

      var uploadOne = function (idx) {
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
        }).then(function (res) {
          if (res && res.code === 200 && res.data && res.data._id) {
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
        }).catch(function (err) {
          console.log('[批量上传] 单条失败', err);
          uploadOne(idx + 1);
        });
      };
      uploadOne(0);
    },

    groupByStage: function () {
      var items = this.data.inspirations;
      var currentStage = this.data.currentStage;
      var currentTag = this.data.currentTag;

      var stageFiltered = items;
      if (currentStage !== 'all') {
        stageFiltered = items.filter(function (item) {
          var rSubId = item.sub_stage_id || item.stage || '';
          return rSubId === currentStage;
        });
      }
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
      if (currentTag !== 'all' && tagCount[currentTag] === undefined) {
        currentTag = 'all';
      }

      items = stageFiltered;

      if (currentTag !== 'all') {
        items = items.filter(function (item) {
          if (!Array.isArray(item.tags)) return false;
          for (var w = 0; w < item.tags.length; w++) {
            if (String(item.tags[w]).trim() === currentTag) return true;
          }
          return false;
        });
      }

      // 分组：收藏案例独立成组置顶，自建灵感图按阶段分组
      var collectedCases = [];
      var otherItems = [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].sourceType === 'case' || items[i].fromCase === true) {
          collectedCases.push(items[i]);
        } else {
          otherItems.push(items[i]);
        }
      }

      var groups = {};
      var groupOrder = [];
      for (var j = 0; j < otherItems.length; j++) {
        var subId = otherItems[j].sub_stage_id || otherItems[j].stage || '';
        var groupName = '';
        if (subId) {
          groupName = stagesData.resolveNameById(subId) || '';
        }
        if (!groupName) {
          groupName = otherItems[j].stageName || '未分类';
        }
        if (!groups[groupName]) {
          groups[groupName] = [];
          groupOrder.push(groupName);
        }
        groups[groupName].push(otherItems[j]);
      }

      var grouped = [];
      // 收藏案例分组置顶
      if (collectedCases.length > 0) {
        grouped.push({ name: '案例收藏', items: collectedCases, isCollection: true });
      }
      for (var k = 0; k < groupOrder.length; k++) {
        grouped.push({ name: groupOrder[k], items: groups[groupOrder[k]] });
      }

      this.setData({ groupedInspirations: grouped, tagOptions: tagOptions, currentTag: currentTag });
    },

    switchStage: function (e) {
      var stage = e.currentTarget.dataset.stage;
      this.setData({ currentStage: stage });
      this.groupByStage();
    },

    switchTag: function (e) {
      var tag = e.currentTarget.dataset.tag;
      this.setData({ currentTag: tag });
      this.groupByStage();
    },

    addInspiration: function () {
      wx.navigateTo({ url: '/pages/inspiration/add' });
    },

    previewImage: function (e) {
      var url = e.currentTarget.dataset.url;
      var urls = e.currentTarget.dataset.urls;
      wx.previewImage({ current: url, urls: urls });
    },

    onTapInspiration: function (e) {
      var id = e.currentTarget.dataset.id;
      var isCase = e.currentTarget.dataset.isCase;
      var caseId = e.currentTarget.dataset.caseId;
      // 收藏的案例 → 跳案例详情页
      if (isCase && caseId) {
        wx.navigateTo({ url: '/pages/square/case-detail?id=' + caseId });
        return;
      }
      if (!id) return;
      wx.navigateTo({ url: '/pages/inspiration/detail?id=' + id });
    },

    onLongPressInspiration: function (e) {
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

    noop: function () {},

    closeActionSheet: function () {
      this.setData({
        actionSheetVisible: false,
        deleteConfirmVisible: false,
        activeActionId: ''
      });
    },

    onTapEdit: function () {
      var id = this.data.activeActionId;
      this.setData({
        actionSheetVisible: false,
        activeActionId: ''
      });
      wx.navigateTo({ url: '/pages/inspiration/add?id=' + id });
    },

    onTapDelete: function () {
      this.setData({ deleteConfirmVisible: true });
    },

    backToActionSheet: function () {
      this.setData({ deleteConfirmVisible: false });
    },

    confirmDelete: function () {
      var id = this.data.activeActionId;
      this.setData({
        actionSheetVisible: false,
        deleteConfirmVisible: false,
        activeActionId: ''
      });
      this.deleteInspiration(id);
    },

    onTapRelease: function () {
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
        success: function (res) {
          if (!res.confirm) return;
          that.setData({ actionSheetVisible: false, activeActionId: '' });
          that.releaseInspiration(id);
        }
      });
    },

    releaseInspiration: function (id) {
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
      }).then(function (r) {
        if (r && r.code === 200) {
          var list = that.data.inspirations.filter(function (item) { return item.id !== id; });
          var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
          wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
          that.setData({ inspirations: list });
          that.groupByStage();
          wx.showToast({ title: '已释放', icon: 'success' });
          that.updateRecoverEntry();
        } else if (r && r.code === 404) {
          var list2 = that.data.inspirations.filter(function (item) { return item.id !== id; });
          var typePrefix2 = wx.getStorageSync('decoration_type') || 'rough';
          wx.setStorageSync(typePrefix2 + '_inspirations', JSON.stringify(list2));
          that.setData({ inspirations: list2 });
          that.groupByStage();
          wx.showToast({ title: '记录已不存在，已清理', icon: 'none' });
        } else {
          wx.showToast({ title: (r && r.message) || '操作失败', icon: 'none' });
        }
      }).catch(function (err) {
        console.log('释放认领失败', err);
        wx.showToast({ title: '操作失败', icon: 'none' });
      });
    },

    deleteInspiration: function (id) {
      var that = this;
      var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
      var app = getApp();
      var openid = app.globalData.openid;
      var isCloudUser = openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false;

      var targetItem = null;
      for (var i = 0; i < that.data.inspirations.length; i++) {
        if (that.data.inspirations[i].id === id) {
          targetItem = that.data.inspirations[i];
          break;
        }
      }
      var cloudId = targetItem && targetItem._id ? targetItem._id : id;

      var list = that.data.inspirations.filter(function (item) {
        return item.id !== id;
      });
      wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
      that.setData({ inspirations: list });
      that.groupByStage();
      wx.showToast({ title: '已删除', icon: 'success' });

      if (isCloudUser) {
        app.callCloudFunction('inspiration', {
          action: 'delete',
          id: cloudId
        }).then(function (r) {
          if (!r || r.code !== 200) {
            console.log('云端删除失败', r);
          }
        }).catch(function (err) {
          console.log('云端删除失败', err);
        });
      }
    },

    loadOrphans: function () {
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
      }).then(function (res) {
        if (that._isUnloaded) return;
        var list = (res && res.code === 200 && res.data) ? res.data : [];
        that.setData({
          orphans: list,
          recoverLoading: false,
          orphansCount: list.length,
          showRecoverEntry: list.length > 0
        });
      }).catch(function (err) {
        if (that._isUnloaded) return;
        console.log('加载孤儿记录失败', err);
        that.setData({ recoverLoading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      });
    },

    closeRecoverSheet: function () {
      this.setData({ recoverSheetVisible: false });
    },

    onFabAdd: function () {
      // V2.5.3 按当前子 Tab 分流：我的发布 → 发布案例；我的灵感 → 添加灵感图
      if (this.data.activeSubTab === 'publish') {
        this.onTapPublishEntry();
      } else {
        this.addInspiration();
      }
    },

    onFabRecover: function () {
      this.loadOrphans();
    },

    claimOneOrphan: function (e) {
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

    closeClaimConfirm: function () {
      this.setData({
        claimConfirmVisible: false,
        claimConfirmItem: null
      });
    },

    confirmClaimOrphan: function () {
      var that = this;
      var item = that.data.claimConfirmItem;
      if (!item) return;
      var id = item._id;
      var app = getApp();
      var openid = app.globalData.openid;

      that.setData({ claimConfirmVisible: false, claimConfirmItem: null });

      var orphans = that.data.orphans.map(function (it) {
        if (it._id === id) it._claimed = true;
        return it;
      });
      that.setData({ orphans: orphans });

      app.callCloudFunction('inspiration', {
        action: 'claimOne',
        id: id,
        openid: openid
      }).then(function (res) {
        if (res && res.code === 200 && res.data) {
          wx.showToast({ title: '已认领', icon: 'success' });
          var claimedRecord = res.data;
          claimedRecord.id = claimedRecord._id;
          var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
          var saved = wx.getStorageSync(typePrefix + '_inspirations');
          var list = [];
          if (saved) {
            try { list = JSON.parse(saved); } catch (e) { list = []; }
          }
          var exists = false;
          for (var i = 0; i < list.length; i++) {
            if (list[i]._id === claimedRecord._id) { exists = true; break; }
          }
          if (!exists) {
            list.unshift(claimedRecord);
            list.sort(function (a, b) {
              var ta = a.createTime || 0;
              var tb = b.createTime || 0;
              return tb - ta;
            });
            wx.setStorageSync(typePrefix + '_inspirations', JSON.stringify(list));
            that.setData({ inspirations: list });
            that.groupByStage();
          }
          var newOrphans = that.data.orphans.filter(function (it) {
            return it._id !== id;
          });
          that.setData({
            orphans: newOrphans,
            orphansCount: newOrphans.length,
            showRecoverEntry: newOrphans.length > 0
          });
        } else {
          wx.showToast({ title: (res && res.message) || '认领失败', icon: 'none' });
          var rollback = that.data.orphans.map(function (it) {
            if (it._id === id) it._claimed = false;
            return it;
          });
          that.setData({ orphans: rollback });
        }
      }).catch(function (err) {
        console.log('认领失败', err);
        wx.showToast({ title: '认领失败', icon: 'none' });
        var rollback2 = that.data.orphans.map(function (it) {
          if (it._id === id) it._claimed = false;
          return it;
        });
        that.setData({ orphans: rollback2 });
      });
    }
  }
});
