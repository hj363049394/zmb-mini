/**
 * AI 助手功能开关
 *
 * ENABLED = false：入口全部隐藏（我的页 / 进度页），线上不可见
 *   —— 类目「深度合成 > AI问答」过审前保持 false，
 *      避免未过审代码提交审核被拒
 * ENABLED = true：入口显示，可正常使用
 *
 * 开发调试：开发者工具里临时改为 true（不要提交 true 到远端，过审后再改）
 */
module.exports = {
  ENABLED: false
};
