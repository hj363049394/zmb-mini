const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/**
 * 内容安全检测云函数
 * - action='checkText'(默认)：调用 msgSecCheck 检测文本
 * - action='checkImage'：调用 imgSecCheck 检测图片（头像等）
 */
exports.main = async (event, context) => {
  const { action = 'checkText' } = event;

  // ===== 文本检测 =====
  if (action === 'checkText') {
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
      // result.result.label: 100 正常，其他为各类违规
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
      console.error('文本内容安全检测失败:', err);
      return { code: 0, msg: '检测服务异常，已放行', err: err.message };
    }
  }

  // ===== 图片检测 =====
  if (action === 'checkImage') {
    const { fileID } = event;
    if (!fileID) {
      return { code: 0, msg: '未提供图片fileID，跳过检测' };
    }
    try {
      // 从云存储下载图片
      const fileRes = await cloud.downloadFile({ fileID: fileID });
      const mediaBuffer = fileRes.fileContent;
      // 调用 imgSecCheck（同步，要求图片 < 1MB）
      // 注意：图片含违规内容时该接口会抛出异常(errCode=87014)，而非在返回值中标识
      await cloud.openapi.security.imgSecCheck({
        media: {
          contentType: 'image/jpeg',
          value: mediaBuffer
        }
      });
      // 未抛异常即表示图片安全
      return { code: 0, msg: '图片安全' };
    } catch (err) {
      // errCode=87014 表示图片含违规内容
      if (err && err.errCode === 87014) {
        return {
          code: 1,
          msg: '图片包含违规信息，请更换后重新上传',
          errCode: 87014
        };
      }
      // 其他异常（下载失败/服务异常等）放行，避免阻塞用户操作
      console.error('图片内容安全检测失败:', err);
      return { code: 0, msg: '检测服务异常，已放行', err: err.message };
    }
  }

  return { code: 0, msg: '未知action，已放行' };
};
