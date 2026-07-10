/**
 * 字段映射层 + 家庭共享工具（V1.14 家庭共享）
 * 云函数侧副本：供 inspiration 云函数 require
 */

var OPENID_FIELD_MAP = {
  users: '_openid', progress_data: '_openid', budget_data: '_openid', misc_data: '_openid',
  inspirations: '_openid', workers: '_openid', feedback: '_openid', tucao_posts: '_openid',
  tucao_replies: '_openid', tucao_useful: '_openid', user_data: '_openid', todos: '_openid',
  families: '_openid',
  bookkeeping: 'openid', budgets: 'openid', stage_progress: 'openid',
  checklist_results: 'openid', checklist_custom: 'openid', latest_reports: 'openid',
  check_results: 'openid', inspection_reports: 'openid'
};

function getOpenidField(collection) { return OPENID_FIELD_MAP[collection] || 'openid'; }

// V1.14 修复：家庭组查询改为按成员 openid + family_id 联合查询
// 原方案仅用 family_id 查询，导致加入家庭组前创建的历史数据（无 family_id）互相看不到
// 新方案：家庭成员创建的所有数据（无论有无 family_id）都可见，加入家庭组立即可见
// memberOpenids: 家庭成员 openid 数组（可选，不传则只查本人 + family_id）
function buildFamilyOrOwnerQuery(collection, openid, familyId, _, memberOpenids) {
  var field = getOpenidField(collection);
  if (!familyId) {
    var soloCond = {};
    soloCond[field] = openid;
    return soloCond;
  }
  if (!_ || !_.or) {
    var fallbackCond = {};
    fallbackCond[field] = openid;
    return fallbackCond;
  }
  var conds = [];
  // 1. 家庭成员 openid 创建的所有数据（无论有无 family_id）
  var memberIds = memberOpenids && memberOpenids.length > 0 ? memberOpenids : [openid];
  for (var i = 0; i < memberIds.length; i++) {
    var memberCond = {};
    memberCond[field] = memberIds[i];
    conds.push(memberCond);
  }
  // 2. family_id 直接匹配的数据（兜底：如历史数据已回填 family_id）
  conds.push({ family_id: familyId });
  return _.or.apply(null, conds);
}

function checkPermission(doc, openid, familyId) {
  if (!doc) return { allowed: false, reason: 'not_exist' };
  if (familyId && doc.family_id === familyId) { return { allowed: true, reason: 'family' }; }
  var docOpenid = doc._openid || doc.openid;
  if (docOpenid === openid) { return { allowed: true, reason: 'owner' }; }
  return { allowed: false, reason: 'no_permission' };
}

module.exports = {
  OPENID_FIELD_MAP: OPENID_FIELD_MAP,
  getOpenidField: getOpenidField, buildFamilyOrOwnerQuery: buildFamilyOrOwnerQuery,
  checkPermission: checkPermission
};
