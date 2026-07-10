/**
 * 字段映射层 + 家庭共享工具（V1.14 家庭共享）
 * 云函数侧副本：供 user/budget/sync/bookkeeping 等云函数 require
 *
 * 注意：微信云开发每个云函数独立部署，不支持跨包 require，
 *       各云函数需各自保留一份 auth.js 副本。
 */

var OPENID_FIELD_MAP = {
  users: '_openid',
  progress_data: '_openid',
  budget_data: '_openid',
  misc_data: '_openid',
  inspirations: '_openid',
  workers: '_openid',
  feedback: '_openid',
  tucao_posts: '_openid',
  tucao_replies: '_openid',
  tucao_useful: '_openid',
  user_data: '_openid',
  todos: '_openid',
  families: '_openid',
  bookkeeping: 'openid',
  budgets: 'openid',
  stage_progress: 'openid',
  checklist_results: 'openid',
  checklist_custom: 'openid',
  latest_reports: 'openid',
  check_results: 'openid',
  inspection_reports: 'openid'
};

function getOpenidField(collection) {
  return OPENID_FIELD_MAP[collection] || 'openid';
}

function buildOwnerQuery(collection, openid) {
  var field = getOpenidField(collection);
  var q = {};
  q[field] = openid;
  return q;
}

function buildFamilyQuery(familyId) {
  if (!familyId) return {};
  return { family_id: familyId };
}

// V1.14 修复：家庭组查询改为按成员 openid + family_id 联合查询
// 原方案仅用 family_id 查询，导致加入家庭组前创建的历史数据（无 family_id）互相看不到
// 新方案：家庭成员创建的所有数据（无论有无 family_id）都可见，加入家庭组立即可见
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
  var memberIds = memberOpenids && memberOpenids.length > 0 ? memberOpenids : [openid];
  for (var i = 0; i < memberIds.length; i++) {
    var memberCond = {};
    memberCond[field] = memberIds[i];
    conds.push(memberCond);
  }
  conds.push({ family_id: familyId });
  return _.or.apply(null, conds);
}

function checkPermission(doc, openid, familyId) {
  if (!doc) return { allowed: false, reason: 'not_exist' };
  if (familyId && doc.family_id === familyId) {
    return { allowed: true, reason: 'family' };
  }
  var docOpenid = doc._openid || doc.openid;
  if (docOpenid === openid) {
    return { allowed: true, reason: 'owner' };
  }
  return { allowed: false, reason: 'no_permission' };
}

var FAMILY_ROLE = {
  OWNER: 'owner',
  MEMBER: 'member'
};

var INVITE_CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
var INVITE_CODE_LENGTH = 6;

function generateInviteCode() {
  var code = '';
  for (var i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_CODE_CHARS.charAt(
      Math.floor(Math.random() * INVITE_CODE_CHARS.length)
    );
  }
  return code;
}

function isValidInviteCode(code) {
  if (!code || typeof code !== 'string') return false;
  if (code.length !== INVITE_CODE_LENGTH) return false;
  var upper = code.toUpperCase();
  for (var i = 0; i < upper.length; i++) {
    if (INVITE_CODE_CHARS.indexOf(upper.charAt(i)) === -1) return false;
  }
  return true;
}

function normalizeInviteCode(code) {
  if (!code) return '';
  return String(code).toUpperCase().replace(/\s/g, '');
}

var FAMILY_MAX_MEMBERS = 6;

function isFamilyFull(memberCount) {
  return memberCount >= FAMILY_MAX_MEMBERS;
}

module.exports = {
  OPENID_FIELD_MAP: OPENID_FIELD_MAP,
  FAMILY_ROLE: FAMILY_ROLE,
  FAMILY_MAX_MEMBERS: FAMILY_MAX_MEMBERS,
  INVITE_CODE_CHARS: INVITE_CODE_CHARS,
  INVITE_CODE_LENGTH: INVITE_CODE_LENGTH,
  getOpenidField: getOpenidField,
  buildOwnerQuery: buildOwnerQuery,
  buildFamilyQuery: buildFamilyQuery,
  buildFamilyOrOwnerQuery: buildFamilyOrOwnerQuery,
  checkPermission: checkPermission,
  generateInviteCode: generateInviteCode,
  isValidInviteCode: isValidInviteCode,
  normalizeInviteCode: normalizeInviteCode,
  isFamilyFull: isFamilyFull
};
