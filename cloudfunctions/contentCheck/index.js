const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/**
 * 内容安全检测云函数
 * - action='checkText'(默认)：调用 msgSecCheck 检测文本
 * - action='checkImage'：调用 imgSecCheck 检测单张图片
 * - action='checkImages'：批量检测多张图片（并发下载+检测，单次云函数调用搞定，
 *   避免 N 张图触发 N 次云函数导致 3 秒超时叠加）
 *
 * 返回码约定：
 *   code: 0  通过（含服务异常放行）
 *   code: 1  含违规内容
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

  // ===== 单张图片检测 =====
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

  // ===== 批量图片检测 =====
  // 解决多图场景下 N 次云函数调用导致 3 秒超时叠加问题
  if (action === 'checkImages') {
    const { fileIDs } = event;
    if (!fileIDs || !Array.isArray(fileIDs) || fileIDs.length === 0) {
      return { code: 0, msg: '未提供图片fileIDs，跳过检测' };
    }

    // 过滤出 cloud:// 前缀的有效 fileID
    const validFileIDs = fileIDs.filter(function (id) {
      return id && id.indexOf('cloud://') === 0;
    });
    if (validFileIDs.length === 0) {
      return { code: 0, msg: '无云存储图片，跳过检测', results: [] };
    }

    // 并发检测每张图，单张失败不阻断其他图
    const checkOne = async function (fileID) {
      try {
        const fileRes = await cloud.downloadFile({ fileID: fileID });
        const mediaBuffer = fileRes.fileContent;
        await cloud.openapi.security.imgSecCheck({
          media: {
            contentType: 'image/jpeg',
            value: mediaBuffer
          }
        });
        return { fileID: fileID, code: 0 };
      } catch (err) {
        if (err && err.errCode === 87014) {
          return { fileID: fileID, code: 1, errCode: 87014 };
        }
        // 单张检测异常（下载失败/服务异常）按放行处理，不阻断整体流程
        console.error('单张图片检测异常:', fileID, err);
        return { fileID: fileID, code: 0, err: err.message };
      }
    };

    try {
      const results = await Promise.all(validFileIDs.map(checkOne));
      // 任一返回 code=1 即整体不通过
      const hasViolation = results.some(function (r) { return r.code === 1; });
      return {
        code: hasViolation ? 1 : 0,
        msg: hasViolation ? '存在违规图片' : '全部图片安全',
        results: results
      };
    } catch (err) {
      // 整体异常时放行，避免阻塞用户
      console.error('批量图片检测失败:', err);
      return { code: 0, msg: '检测服务异常，已放行', err: err.message };
    }
  }

  return { code: 0, msg: '未知action，已放行' };
};
