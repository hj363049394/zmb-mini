const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  try {
    // 调用微信接口生成小程序码
    const result = await cloud.openapi.wxacode.get({
      path: 'pages/checklist/checklist',
      width: 280
    });

    if (result.buffer) {
      // 将图片上传到云存储
      const uploadResult = await cloud.uploadFile({
        cloudPath: 'qrcode/wxacode.png',
        fileContent: result.buffer
      });

      return {
        code: 0,
        fileID: uploadResult.fileID
      };
    } else {
      return { code: -1, msg: '生成小程序码失败' };
    }
  } catch (err) {
    console.error('生成小程序码失败:', err);
    return { code: -1, msg: '生成失败', error: err.message };
  }
};
