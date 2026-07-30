/**
 * 手机号授权功能配置
 *
 * 当前状态：
 *   ✅ 正式授权已启用（MOCK_PHONE_AUTH_ENABLED=false，使用 wx.getPhoneNumber）
 *   🧪 模拟授权已关闭（主体变更完成，企业主体已支持 getPhoneNumber 接口）
 *
 * 历史说明：
 *   主体变更前为个人主体，无法使用 wx.getPhoneNumber，曾用模拟模式测试全流程
 *   主体变更后切换为正式模式，组件会自动调用 wx.getPhoneNumber 获取真实手机号
 */

module.exports = {
  // ===== 模拟授权模式（主体变更前测试用，现已关闭）=====
  // 主体变更前无法使用 wx.getPhoneNumber（需企业主体），开启此开关后：
  //   - 授权按钮正常显示
  //   - 点击后弹出确认框模拟获取手机号（使用预设号码 138****8888）
  //   - 确认后调用云函数 bindPhone（mock 模式）写入 users 表
  //   - 全流程体验与正式授权一致，仅不获取真实手机号
  // ✅ 主体变更已完成，关闭模拟模式，启用正式授权
  MOCK_PHONE_AUTH_ENABLED: false,

  // 模拟授权时使用的预设手机号
  MOCK_PHONE: '13800008888',
  MOCK_MASKED_PHONE: '138****8888',

  // ===== 冷却机制（9 档递增，单位：天）=====
  COOLDOWN_STEPS: [3, 5, 7, 15, 20, 30, 60, 90, 180],

  // ===== 本地存储键名 =====
  STORAGE_KEYS: {
    AUTHORIZED: 'phone_authorized',           // boolean 是否已授权
    MASKED_PHONE: 'phone_masked',             // string 脱敏手机号
    REJECT_COUNT: 'phone_auth_reject_count',  // number 累计拒绝次数
    LAST_SHOW_TIME: 'phone_auth_last_show_time', // timestamp 上次弹窗时间
    HINT_DISMISSED_TODAY: 'phone_hint_dismissed_date' // string 当天已关闭轻提示（存日期）
  },

  // ===== 场景定义 =====
  SCENES: {
    // A 类：首次触发（仅触发一次，无冷却）
    A1_BILL_FIRST:    { type: 'A', key: 'a1_bill_first',    storageKey: 'phone_auth_a1_triggered' },
    A2_CHECKLIST_FIRST:{ type: 'A', key: 'a2_checklist_first',storageKey: 'phone_auth_a2_triggered' },
    A3_PROGRESS_FIRST:{ type: 'A', key: 'a3_progress_first', storageKey: 'phone_auth_a3_triggered' },
    A4_DOWNLOAD_FIRST:{ type: 'A', key: 'a4_download_first', storageKey: 'phone_auth_a4_triggered' },
    // B 类：持续触点（有冷却）
    B1_BILL:          { type: 'B', key: 'b1_bill' },
    B2_CHECKLIST:     { type: 'B', key: 'b2_checklist' },
    B3_PROGRESS:      { type: 'B', key: 'b3_progress' },
    B4_BUDGET:        { type: 'B', key: 'b4_budget' },
    B5_DOWNLOAD:      { type: 'B', key: 'b5_download' },
    B6_SHARE:         { type: 'B_hint', key: 'b6_share' },
    B7_FAMILY:        { type: 'B_hint', key: 'b7_family' },
    // C 类：用户主动触发（无冷却，不记录拒绝）
    C1_BIND:          { type: 'C', key: 'c1_bind' }
  }
};
