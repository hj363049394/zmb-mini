/**
 * 知识库收藏工具
 * 存储结构：localStorage key = 'kb_favorites'
 * value: 收藏对象数组 [{key, source, id, title, categoryId, categoryName, archiveNo, collectedAt}]
 *
 * 唯一键规则：{source}_{id}，避免不同数据源 id 冲突
 */
var STORAGE_KEY = 'kb_favorites';

// 读取全部收藏（按收藏时间倒序）
function getAll() {
  var list = wx.getStorageSync(STORAGE_KEY);
  if (!list || !Array.isArray(list)) return [];
  return list.slice().sort(function (a, b) {
    return (b.collectedAt || 0) - (a.collectedAt || 0);
  });
}

// 是否已收藏
function isFavorited(source, id) {
  var key = source + '_' + id;
  var list = getAll();
  for (var i = 0; i < list.length; i++) {
    if (list[i].key === key) return true;
  }
  return false;
}

// 批量判断（用于列表页显示收藏图标，避免循环调用）
function getFavoritedKeys() {
  var list = getAll();
  var map = {};
  for (var i = 0; i < list.length; i++) {
    map[list[i].key] = true;
  }
  return map;
}

// 添加收藏（已存在则忽略）
function add(item) {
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
  wx.setStorageSync(STORAGE_KEY, list);
  return true;
}

// 移除收藏
function remove(source, id) {
  var list = wx.getStorageSync(STORAGE_KEY);
  if (!list || !Array.isArray(list)) return false;
  var key = source + '_' + id;
  var newList = list.filter(function (it) { return it.key !== key; });
  if (newList.length === list.length) return false;
  wx.setStorageSync(STORAGE_KEY, newList);
  return true;
}

// 切换收藏状态，返回 true=已收藏 false=已取消
function toggle(item) {
  if (isFavorited(item.source, item.id)) {
    remove(item.source, item.id);
    return false;
  } else {
    add(item);
    return true;
  }
}

// 收藏总数
function count() {
  return getAll().length;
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

module.exports = {
  getAll: getAll,
  isFavorited: isFavorited,
  getFavoritedKeys: getFavoritedKeys,
  add: add,
  remove: remove,
  toggle: toggle,
  count: count,
  getGroupedByCategory: getGroupedByCategory
};
