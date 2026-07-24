/**
 * 知识库收藏工具（云端同步版）
 * 同步模式与 bookkeeping 一致：
 *   - 本地 localStorage 即时读写（保证 UI 流畅）
 *   - 操作后异步推送到云端（add/remove）
 *   - 页面 onShow 调 syncFromCloud 拉取云端全量并合并本地独有项
 *   - 本地无 _id 的离线记录批量补传
 *
 * 本地存储结构：localStorage key = 'kb_favorites'
 * value: [{_id?, key, source, id, title, categoryId, categoryName, archiveNo, collectedAt}]
 *   _id：云端文档 ID，有值表示已同步；无值表示本地新增未同步
 *
 * 云端集合：knowledge_favorites
 *   字段：openid, favKey, source, id, title, categoryId, categoryName, archiveNo, created_at
 */
var STORAGE_KEY = 'kb_favorites';

// ===== 本地存储读写 =====

// 读取本地全部收藏（按收藏时间倒序）
function getAll() {
  var list = wx.getStorageSync(STORAGE_KEY);
  if (!list || !Array.isArray(list)) return [];
  return list.slice().sort(function (a, b) {
    return (b.collectedAt || 0) - (a.collectedAt || 0);
  });
}

// 写入本地（全量覆盖）
function saveLocal(list) {
  wx.setStorageSync(STORAGE_KEY, list || []);
}

// 是否已收藏（仅查本地）
function isFavorited(source, id) {
  var key = source + '_' + id;
  var list = getAll();
  for (var i = 0; i < list.length; i++) {
    if (list[i].key === key) return true;
  }
  return false;
}

// 批量判断（用于列表页显示收藏图标）
function getFavoritedKeys() {
  var list = getAll();
  var map = {};
  for (var i = 0; i < list.length; i++) {
    map[list[i].key] = true;
  }
  return map;
}

// 收藏总数（本地）
function count() {
  return getAll().length;
}

// ===== 云端同步 =====

// 获取 app 实例（延迟获取，避免循环依赖）
function getAppInstance() {
  try { return getApp(); } catch (e) { return null; }
}

// 云端是否可用
function isCloudAvailable() {
  var app = getAppInstance();
  return !!(app && app.globalData && app.globalData.openid && app.globalData.cloudAvailable !== false);
}

// 获取 openid
function getOpenid() {
  var app = getAppInstance();
  return (app && app.globalData && app.globalData.openid) || '';
}

// 调用云函数
function callCloud(data) {
  var app = getAppInstance();
  if (!app) return Promise.reject({ errMsg: 'app 未就绪' });
  return app.callCloudFunction('knowledgeFavorite', data);
}

// 添加收藏到本地（不调云端）
function addLocal(item) {
  var list = wx.getStorageSync(STORAGE_KEY);
  if (!list || !Array.isArray(list)) list = [];
  var key = item.source + '_' + item.id;
  for (var i = 0; i < list.length; i++) {
    if (list[i].key === key) return false; // 已存在
  }
  list.push({
    key: key,
    source: item.source,
    id: item.id,
    title: item.title || '',
    categoryId: item.categoryId || 0,
    categoryName: item.categoryName || '',
    archiveNo: item.archiveNo || '',
    collectedAt: Date.now()
  });
  saveLocal(list);
  return true;
}

// 从本地移除（不调云端）
function removeLocal(source, id) {
  var list = wx.getStorageSync(STORAGE_KEY);
  if (!list || !Array.isArray(list)) return false;
  var key = source + '_' + id;
  var newList = list.filter(function (it) { return it.key !== key; });
  if (newList.length === list.length) return false;
  saveLocal(newList);
  return true;
}

// 切换收藏状态（本地即时 + 异步云端）
// 返回 true=已收藏 false=已取消
function toggle(item) {
  var source = item.source;
  var id = item.id;
  var favKey = source + '_' + id;
  var nowFavored;
  var removedItem = null;

  if (isFavorited(source, id)) {
    // 取消收藏：先记录被删项（用于回滚），再删本地
    var allList = getAll();
    for (var i = 0; i < allList.length; i++) {
      if (allList[i].key === favKey) { removedItem = allList[i]; break; }
    }
    removeLocal(source, id);
    nowFavored = false;
  } else {
    addLocal(item);
    nowFavored = true;
  }

  // 异步推送云端（失败不影响 UI，下次 syncFromCloud 会修正）
  if (isCloudAvailable()) {
    if (nowFavored) {
      // 添加到云端
      callCloud({
        type: 'add',
        openid: getOpenid(),
        favKey: favKey,
        source: source,
        id: id,
        title: item.title || '',
        categoryId: item.categoryId || 0,
        categoryName: item.categoryName || '',
        archiveNo: item.archiveNo || ''
      }).then(function (res) {
        if (res && res.code === 0 && res.record_id) {
          // 回填 _id 到本地
          var curList = wx.getStorageSync(STORAGE_KEY);
          if (curList && Array.isArray(curList)) {
            for (var j = 0; j < curList.length; j++) {
              if (curList[j].key === favKey) {
                curList[j]._id = res.record_id;
                break;
              }
            }
            saveLocal(curList);
          }
        }
      }).catch(function (err) {
        console.warn('[favorite] 云端添加失败，将在下次同步时补传:', err);
      });
    } else {
      // 从云端移除
      callCloud({
        type: 'remove',
        openid: getOpenid(),
        favKey: favKey
      }).then(function (res) {
        // 成功，本地已删
      }).catch(function (err) {
        console.warn('[favorite] 云端移除失败，将在下次同步时修正:', err);
        // 回滚本地（保守起见，把删掉的加回去）
        if (removedItem) {
          var curList = wx.getStorageSync(STORAGE_KEY);
          if (curList && Array.isArray(curList)) {
            curList.push(removedItem);
            saveLocal(curList);
          }
        }
      });
    }
  }

  return nowFavored;
}

// 从云端拉取并合并到本地（页面 onShow 调用）
// 返回 Promise，resolve 后本地已是最新
function syncFromCloud() {
  if (!isCloudAvailable()) return Promise.resolve(false);

  var localRecords = getAll();
  // 收集本地 _id，用于认领孤儿记录
  var localIds = [];
  for (var i = 0; i < localRecords.length; i++) {
    if (localRecords[i]._id) localIds.push(localRecords[i]._id);
  }

  return callCloud({
    type: 'list',
    openid: getOpenid(),
    localIds: localIds
  }).then(function (res) {
    if (!res || res.code !== 0) return false;
    var cloudRecords = res.list || [];

    // 转换云端记录为本地格式
    var cloudItems = cloudRecords.map(function (it) {
      return {
        _id: it._id,
        key: it.favKey,
        source: it.source || '',
        id: it.id || '',
        title: it.title || '',
        categoryId: it.categoryId || 0,
        categoryName: it.categoryName || '',
        archiveNo: it.archiveNo || '',
        collectedAt: it.created_at ? new Date(it.created_at).getTime() : Date.now()
      };
    });

    // 合并：云端全量 + 本地独有项（无 _id 的为本地新增未同步）
    var cloudKeys = {};
    for (var k = 0; k < cloudItems.length; k++) {
      cloudKeys[cloudItems[k].key] = cloudItems[k];
    }

    var mergedList = cloudItems.slice();
    for (var j = 0; j < localRecords.length; j++) {
      var localItem = localRecords[j];
      // 本地独有项：无 _id（未同步）或云端没有这个 key
      if (!localItem._id) {
        // 避免重复（云端可能刚加上）
        if (!cloudKeys[localItem.key]) {
          mergedList.push(localItem);
        }
      }
    }

    // 按 collectedAt 降序
    mergedList.sort(function (a, b) {
      return (b.collectedAt || 0) - (a.collectedAt || 0);
    });

    saveLocal(mergedList);

    // 批量补传本地无 _id 的离线记录
    uploadLocalOnlyRecords(mergedList);

    return true;
  }).catch(function (err) {
    console.warn('[favorite] 云端同步失败:', err);
    return false;
  });
}

// 批量上传本地离线收藏（无 _id 的历史记录）到云端
function uploadLocalOnlyRecords(list) {
  if (!isCloudAvailable()) return;
  var pending = [];
  for (var i = 0; i < list.length; i++) {
    if (!list[i]._id) pending.push(list[i]);
  }
  if (pending.length === 0) return;

  console.log('[favorite] 批量上传本地离线收藏:', pending.length, '条');
  var uploadOne = function (idx) {
    if (idx >= pending.length) {
      console.log('[favorite] 批量上传完成');
      return;
    }
    var item = pending[idx];
    callCloud({
      type: 'add',
      openid: getOpenid(),
      favKey: item.key,
      source: item.source,
      id: item.id,
      title: item.title,
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      archiveNo: item.archiveNo,
      created_at: item.collectedAt || ''
    }).then(function (res) {
      if (res && res.code === 0 && res.record_id) {
        // 回填 _id 到本地
        var curList = wx.getStorageSync(STORAGE_KEY);
        if (curList && Array.isArray(curList)) {
          for (var j = 0; j < curList.length; j++) {
            if (curList[j].key === item.key) {
              curList[j]._id = res.record_id;
              break;
            }
          }
          saveLocal(curList);
        }
      }
      uploadOne(idx + 1);
    }).catch(function (err) {
      console.warn('[favorite] 单条上传失败:', item.key, err);
      uploadOne(idx + 1);
    });
  };
  uploadOne(0);
}

// 清空全部收藏（清除数据时调用，同时清云端）
function removeAll() {
  saveLocal([]);
  if (isCloudAvailable()) {
    callCloud({
      type: 'removeAll',
      openid: getOpenid()
    }).catch(function (err) {
      console.warn('[favorite] 云端清空失败:', err);
    });
  }
}

// 按分类分组返回 [{categoryName, categoryId, items:[]}]
function getGroupedByCategory() {
  var list = getAll();
  var groups = {};
  var order = [];
  list.forEach(function (it) {
    var gKey = it.categoryName || '其他';
    if (!groups[gKey]) {
      groups[gKey] = { categoryName: gKey, categoryId: it.categoryId, items: [] };
      order.push(gKey);
    }
    groups[gKey].items.push(it);
  });
  return order.map(function (k) { return groups[k]; });
}

// 清理历史 tip_ 开头的逐条要点收藏记录（已废弃该功能）
// 同时清理云端对应记录，返回清理数量
function cleanupTipRecords() {
  var list = getAll();
  var remain = [];
  var removedKeys = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].source === 'tip') {
      removedKeys.push(list[i].key);
    } else {
      remain.push(list[i]);
    }
  }
  if (removedKeys.length === 0) return 0;
  saveLocal(remain);
  // 异步清理云端
  if (isCloudAvailable()) {
    removedKeys.forEach(function (favKey) {
      callCloud({
        type: 'remove',
        openid: getOpenid(),
        favKey: favKey
      }).catch(function () {});
    });
  }
  console.log('[favorite] 清理历史 tip 记录:', removedKeys.length, '条');
  return removedKeys.length;
}

module.exports = {
  getAll: getAll,
  isFavorited: isFavorited,
  getFavoritedKeys: getFavoritedKeys,
  count: count,
  toggle: toggle,
  remove: function (source, id) {
    // 单纯移除（用于收藏列表页的删除按钮，不走 toggle）
    var favKey = source + '_' + id;
    var removedItem = null;
    var allList = getAll();
    for (var i = 0; i < allList.length; i++) {
      if (allList[i].key === favKey) { removedItem = allList[i]; break; }
    }
    var ok = removeLocal(source, id);
    if (ok && isCloudAvailable()) {
      callCloud({
        type: 'remove',
        openid: getOpenid(),
        favKey: favKey
      }).catch(function (err) {
        console.warn('[favorite] 云端移除失败，回滚本地:', err);
        if (removedItem) {
          var curList = wx.getStorageSync(STORAGE_KEY);
          if (curList && Array.isArray(curList)) {
            curList.push(removedItem);
            saveLocal(curList);
          }
        }
      });
    }
    return ok;
  },
  syncFromCloud: syncFromCloud,
  removeAll: removeAll,
  getGroupedByCategory: getGroupedByCategory,
  cleanupTipRecords: cleanupTipRecords
};
