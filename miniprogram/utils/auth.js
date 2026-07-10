/**
 * 字段映射层 + 家庭共享工具（V1.14 家庭共享）
 *
 * 用途：
 *   1. 封装 openid 字段命名分裂差异（_openid vs openid），统一对外接口
 *   2. 提供家庭组查询构造与权限校验辅助函数
 *   3. 提供邀请码生成/校验工具
 *
 * 设计决策（V1.14 关键决策 #1/#2）：
 *   - 不做 openid 字段强制统一（避免大规模数据迁移风险）
 *   - 通过此映射层封装字段差异，零数据迁移
 *
 * 使用范围：
 *   - 前端：邀请码相关工具 + 共享状态判断
 *   - 云函数：复制本文件到各云函数目录下 require 使用
 *     （微信云开发每个云函数独立部署，不支持跨包 require）
 */

// ==================== openid 字段映射表 ====================
// V1.14：不强制统一，通过此映射封装差异
// 9 个集合用 _openid（带下划线）
// 8 个集合用 openid（无下划线）
var OPENID_FIELD_MAP = {
  // 带 _openid（云函数 add 时需手动写）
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
  families: '_openid', // 家庭组集合：owner_openid 单独标识创建者
  // 无 _openid（旧集合，保持原样不迁移）
  bookkeeping: 'openid',
  budgets: 'openid',
  stage_progress: 'openid',
  checklist_results: 'openid',
  checklist_custom: 'openid',
  latest_reports: 'openid',
  check_results: 'openid',
  inspection_reports: 'openid'
};

// 获取集合对应的 openid 字段名
function getOpenidField(collection) {
  return OPENID_FIELD_MAP[collection] || 'openid';
}

// 构造单用户查询（仅本人数据）
function buildOwnerQuery(collection, openid) {
  var field = getOpenidField(collection);
  var q = {};
  q[field] = openid;
  return q;
}

// 构造家庭组查询（家庭组所有成员数据）
function buildFamilyQuery(familyId) {
  if (!familyId) return {};
  return { family_id: familyId };
}

// 构造"本人 OR 家庭"OR 查询
// 参数 _ 为 db.command，用于支持 OR 查询
// 返回可直接传入 where() 的查询对象
function buildFamilyOrOwnerQuery(collection, openid, familyId, _) {
  var field = getOpenidField(collection);
  var ownerCond = {};
  ownerCond[field] = openid;
  if (!familyId) return ownerCond;
  var familyCond = { family_id: familyId };
  if (_ && _.or) {
    return _.or(ownerCond, familyCond);
  }
  // 兜底：无 db.command 时只查本人（不应发生）
  return ownerCond;
}

// 权限校验：检查文档是否属于本人或家庭组
// 返回 { allowed: bool, reason: 'owner'|'family'|'no_permission'|'not_exist' }
function checkPermission(doc, openid, familyId) {
  if (!doc) return { allowed: false, reason: 'not_exist' };
  // 优先检查 family_id（家庭组成员可访问）
  if (familyId && doc.family_id === familyId) {
    return { allowed: true, reason: 'family' };
  }
  // 检查 openid 是否匹配（本人创建，兼容 _openid/openid 两种字段）
  var docOpenid = doc._openid || doc.openid;
  if (docOpenid === openid) {
    return { allowed: true, reason: 'owner' };
  }
  return { allowed: false, reason: 'no_permission' };
}

// ==================== 家庭组角色 ====================
var FAMILY_ROLE = {
  OWNER: 'owner',   // 创建者（户主）
  MEMBER: 'member'  // 普通成员
};

// ==================== 邀请码工具 ====================
// V1.14 关键决策 #5：31 字符集，排除易混淆字符 0/O/1/I/L
var INVITE_CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
var INVITE_CODE_LENGTH = 6;

// 生成 6 位邀请码
function generateInviteCode() {
  var code = '';
  for (var i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_CODE_CHARS.charAt(
      Math.floor(Math.random() * INVITE_CODE_CHARS.length)
    );
  }
  return code;
}

// 校验邀请码格式（6 位，字符集内）
function isValidInviteCode(code) {
  if (!code || typeof code !== 'string') return false;
  if (code.length !== INVITE_CODE_LENGTH) return false;
  var upper = code.toUpperCase();
  for (var i = 0; i < upper.length; i++) {
    if (INVITE_CODE_CHARS.indexOf(upper.charAt(i)) === -1) return false;
  }
  return true;
}

// 规范化邀请码（转大写、去空格）
function normalizeInviteCode(code) {
  if (!code) return '';
  return String(code).toUpperCase().replace(/\s/g, '');
}

// ==================== 家庭组最大成员数 ====================
var FAMILY_MAX_MEMBERS = 6;

// 家庭组成员上限校验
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
