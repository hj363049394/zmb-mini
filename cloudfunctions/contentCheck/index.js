const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/**
 * 内容安全检测云函数
 * 调用微信 msgSecCheck 接口检测文本内容是否合规
 */
exports.main = async (event, context) => {
  const { content, scene = 2, openid } = event;

  if (!content || !content.trim()) {
    return { code: 0, msg: '内容为空，跳过检测' };
  }

  try {
    const result = await cloud.openapi.security.msgSecCheck({
      version: 2,
      scene: scene,
      openid: openid,
      content: content
    });

    // result.result.label:
    // 100   正常
    // 10001 广告
    // 20001 时政
    // 20002 色情
    // 20003 辱骂
    // 30001 灌水
    // 30002 违法犯罪
    // 30003 欺诈
    // 30004 低俗
    // 30005 侵权
    // 30006 其他
    if (result.result.label === 100) {
      return { code: 0, msg: '内容安全', label: 100 };
    } else {
      return {
        code: 1,
        msg: '内容包含违规信息，请修改后重新发布',
        label: result.result.label
      };
    }
  } catch (err) {
    console.error('内容安全检测失败:', err);
    // 检测失败时放行，避免阻塞用户操作
    return { code: 0, msg: '检测服务异常，已放行', err: err.message };
  }
};
