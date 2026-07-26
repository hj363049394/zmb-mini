/**
 * 手机号授权工具模块
 *
 * 职责：
 *   1. 检查链：是否已授权 → 场景类型判断 → 冷却检查
 *   2. 冷却机制：9 档递增（3→5→7→15→20→30→60→90→180天）
 *   3. 场景管理：A 类首次触发标记、B 类冷却判断
 *   4. 状态管理：本地存储 + globalData 同步
 *
 * 使用方式：
 *   var phoneAuth = require('../../utils/phone-auth.js');
 *
 *   // 检查并触发引导
 *   phoneAuth.checkAndShow(page, 'a1_bill_first', { billCount: 1, billAmount: 500 });
 *
 *   // 授权成功后同步状态
 *   phoneAuth.onAuthorized('138****1234');
 *
 *   // 获取授权状态
 *   phoneAuth.isAuthorized();
 */

var config = require('../config/phone-auth.js');

var DAY_MS = 24 * 60 * 60 * 1000;

// ==================== 场景查找 ====================

/**
 * 通过 sceneKey 查找场景定义
 * config.SCENES 的属性名是大写（如 A1_BILL_FIRST），但调用方传入的是小写 key（如 a1_bill_first）
 * 此函数通过 key 字段查找场景，避免属性名不匹配
 * @param {string} sceneKey 场景 key（如 'a1_bill_first'）
 * @returns {object|null} 场景定义对象
 */
function findScene(sceneKey) {
  var scenes = config.SCENES;
  for (var name in scenes) {
    if (scenes.hasOwnProperty(name) && scenes[name].key === sceneKey) {
      return scenes[name];
    }
  }
  return null;
}

// ==================== 状态管理 ====================

/**
 * 是否已授权手机号
 */
function isAuthorized() {
  return !!wx.getStorageSync(config.STORAGE_KEYS.AUTHORIZED);
}

/**
 * 获取脱敏手机号
 */
function getMaskedPhone() {
  return wx.getStorageSync(config.STORAGE_KEYS.MASKED_PHONE) || '';
}

/**
 * 授权成功后同步状态
 * @param {string} maskedPhone 脱敏手机号
 */
function onAuthorized(maskedPhone) {
  wx.setStorageSync(config.STORAGE_KEYS.AUTHORIZED, true);
  wx.setStorageSync(config.STORAGE_KEYS.MASKED_PHONE, maskedPhone || '');
  // 清除冷却状态
  wx.removeStorageSync(config.STORAGE_KEYS.REJECT_COUNT);
  wx.removeStorageSync(config.STORAGE_KEYS.LAST_SHOW_TIME);

  // 同步 globalData
  var app = getApp();
  if (app && app.globalData) {
    app.globalData.isPhoneAuthorized = true;
    app.globalData.maskedPhone = maskedPhone || '';
  }
}

/**
 * 解绑手机号
 */
function onUnbind() {
  wx.removeStorageSync(config.STORAGE_KEYS.AUTHORIZED);
  wx.removeStorageSync(config.STORAGE_KEYS.MASKED_PHONE);

  var app = getApp();
  if (app && app.globalData) {
    app.globalData.isPhoneAuthorized = false;
    app.globalData.maskedPhone = '';
  }
}

// ==================== 检查链 ====================

/**
 * 检查是否应该展示引导
 * @param {string} sceneKey 场景 key（见 config.SCENES）
 * @returns {boolean} 是否应该展示
 */
function shouldShow(sceneKey) {
  // 1. 已授权 → 跳过
  if (isAuthorized()) return false;

  var scene = findScene(sceneKey);
  if (!scene) return false;

  // C 类无限制
  if (scene.type === 'C') return true;

  // A 类：检查是否已触发过
  if (scene.type === 'A') {
    var triggered = wx.getStorageSync(scene.storageKey);
    if (triggered) return false;
    return true;
  }

  // B_hint 类：不记录拒绝，仅检查已授权
  if (scene.type === 'B_hint') {
    return true;
  }

  // B 类：检查冷却期
  if (scene.type === 'B') {
    return isCooldownPassed();
  }

  return false;
}

/**
 * 冷却期是否已过
 */
function isCooldownPassed() {
  var lastShowTime = wx.getStorageSync(config.STORAGE_KEYS.LAST_SHOW_TIME);
  if (!lastShowTime) return true;

  var rejectCount = wx.getStorageSync(config.STORAGE_KEYS.REJECT_COUNT) || 0;
  var cooldownDays = config.COOLDOWN_STEPS[Math.min(rejectCount, config.COOLDOWN_STEPS.length - 1)];
  var elapsed = Date.now() - lastShowTime;

  return elapsed >= cooldownDays * DAY_MS;
}

/**
 * 获取当前剩余冷却天数（0 表示已过）
 */
function getRemainingCooldownDays() {
  var lastShowTime = wx.getStorageSync(config.STORAGE_KEYS.LAST_SHOW_TIME);
  if (!lastShowTime) return 0;

  var rejectCount = wx.getStorageSync(config.STORAGE_KEYS.REJECT_COUNT) || 0;
  var cooldownDays = config.COOLDOWN_STEPS[Math.min(rejectCount, config.COOLDOWN_STEPS.length - 1)];
  var remaining = cooldownDays * DAY_MS - (Date.now() - lastShowTime);

  return remaining > 0 ? Math.ceil(remaining / DAY_MS) : 0;
}

// ==================== 拒绝/触发记录 ====================

/**
 * 记录拒绝（用户点击"稍后"）
 */
function recordReject() {
  var count = wx.getStorageSync(config.STORAGE_KEYS.REJECT_COUNT) || 0;
  wx.setStorageSync(config.STORAGE_KEYS.REJECT_COUNT, count + 1);
  wx.setStorageSync(config.STORAGE_KEYS.LAST_SHOW_TIME, Date.now());
}

/**
 * 标记 A 类场景已触发
 */
function markSceneTriggered(sceneKey) {
  var scene = findScene(sceneKey);
  if (scene && scene.type === 'A' && scene.storageKey) {
    wx.setStorageSync(scene.storageKey, true);
  }
}

// ==================== 核心入口：检查并展示 ====================

/**
 * 检查并展示手机号授权引导
 * @param {object} page 当前页面实例（用于 selectComponent）
 * @param {string} sceneKey 场景 key
 * @param {object} sceneData 动态数据（billCount, billAmount, checklistCount 等）
 * @returns {boolean} 是否真正展示弹窗（false 表示已授权/冷却中/组件缺失/已被覆盖）
 */
function checkAndShow(page, sceneKey, sceneData) {
  if (!page || !shouldShow(sceneKey)) return false;

  var modal = page.selectComponent('#phone-auth-modal');
  if (!modal) {
    // 当前页面未注册 phone-auth-modal 组件，跳过
    return false;
  }

  // 展示弹窗（show 返回 false 表示已有弹窗展示中，避免覆盖）
  var shown = modal.show(sceneKey, sceneData || {});
  if (!shown) return false;

  // 仅在弹窗真正展示时标记 A 类已触发（避免 navigateBack 销毁页面导致 A 类被永久浪费）
  markSceneTriggered(sceneKey);
  return true;
}

// ==================== L1 轻提示 ====================

/**
 * 检查是否应展示 L1 轻提示
 */
function shouldShowHint() {
  if (isAuthorized()) return false;
  var today = new Date().toDateString();
  var dismissed = wx.getStorageSync(config.STORAGE_KEYS.HINT_DISMISSED_TODAY);
  return dismissed !== today;
}

/**
 * 关闭 L1 轻提示（当天不再展示）
 */
function dismissHint() {
  var today = new Date().toDateString();
  wx.setStorageSync(config.STORAGE_KEYS.HINT_DISMISSED_TODAY, today);
}

// ==================== 话术生成 ====================

/**
 * 根据场景和数据生成动态话术
 * @param {string} sceneKey 场景 key
 * @param {object} data 场景数据
 * @returns {string} 话术文本
 */
function generateMessage(sceneKey, data) {
  var scene = findScene(sceneKey);
  if (!scene) return '绑定手机号，装修数据全设备同步';

  var hasData = data && Object.keys(data).length > 0;

  switch (scene.key) {
    case 'a1_bill_first':
    case 'b1_bill':
      if (hasData && data.billCount) {
        var amountText = data.billAmount ? '，累计 ' + formatNumber(data.billAmount) + ' 元装修花费' : '';
        return '已记录 ' + data.billCount + ' 笔账单' + amountText;
      }
      return '绑定手机号，记账数据永不丢失';

    case 'a2_checklist_first':
    case 'b2_checklist':
      if (hasData && data.checklistCount) {
        return '已完成 ' + data.checklistCount + ' 项验收，装修进度一目了然';
      }
      return '绑定手机号，验收记录全设备同步';

    case 'a3_progress_first':
    case 'b3_progress':
      if (hasData && data.stageName) {
        return '进度已推进至 ' + data.stageName + '，装修路上不迷路';
      }
      return '绑定手机号，装修进度全设备跟踪';

    case 'a4_download_first':
    case 'b5_download':
      if (hasData && data.downloadCount) {
        return '已解锁 ' + data.downloadCount + ' 份资料，换手机也能找回';
      }
      return '绑定手机号，已购资料永久保存';

    case 'b4_budget':
      if (hasData && data.budgetStageCount) {
        return '预算已设置 ' + data.budgetStageCount + ' 个阶段，装修花费清晰可控';
      }
      return '绑定手机号，预算数据全设备同步';

    case 'b6_share':
      return '绑定手机号，接收装修节点提醒';

    case 'b7_family':
      return '绑定手机号，家人信息同步更安心';

    default:
      return '绑定手机号，装修数据全设备同步';
  }
}

function formatNumber(n) {
  if (n >= 10000) {
    return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
  }
  return String(n);
}

module.exports = {
  isAuthorized: isAuthorized,
  getMaskedPhone: getMaskedPhone,
  onAuthorized: onAuthorized,
  onUnbind: onUnbind,
  shouldShow: shouldShow,
  isCooldownPassed: isCooldownPassed,
  getRemainingCooldownDays: getRemainingCooldownDays,
  recordReject: recordReject,
  markSceneTriggered: markSceneTriggered,
  checkAndShow: checkAndShow,
  shouldShowHint: shouldShowHint,
  dismissHint: dismissHint,
  generateMessage: generateMessage,
  config: config
};
