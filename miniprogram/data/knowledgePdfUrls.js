/**
 * 知识库 PDF 在线阅读 URL 映射（前端镜像）
 * 与 cloudfunctions/createDownloadUrl/index.js 的 PRODUCT_FILE_MAP 保持同步
 * 仅用于 web-view 在线阅读；下载文件仍走 createDownloadUrl 云函数鉴权
 */
var OSS_BASE = 'https://bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/';

var PDF_URL_MAP = {
  'knowledge_cat_1':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-01_%E5%B7%A5%E7%A7%8D%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf',
  'knowledge_cat_2':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-02_%E8%A3%85%E4%BF%AE%E6%A0%87%E5%87%86%E8%A7%84%E8%8C%83%E5%BA%93.pdf',
  'knowledge_cat_3':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-03_%E8%A3%85%E4%BF%AE%E5%89%8D%E6%9C%9F%E8%A7%84%E5%88%92.pdf',
  'knowledge_cat_4':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-04_%E8%A3%85%E4%BF%AE%E5%90%88%E5%90%8C%E4%B8%8E%E6%B3%95%E5%BE%8B%E4%BF%9D%E9%9A%9C.pdf',
  'knowledge_cat_5':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-05_%E8%A3%85%E4%BF%AE%E9%A2%84%E7%AE%97%E4%B8%8E%E6%88%90%E6%9C%AC%E6%8E%A7%E5%88%B6.pdf',
  'knowledge_cat_6':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-06_%E8%A3%85%E4%BF%AE%E6%9D%90%E6%96%99%E9%80%89%E8%B4%AD%E6%8C%87%E5%8D%97.pdf',
  'knowledge_cat_7':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-07_%E8%A3%85%E4%BF%AE%E5%B7%A5%E6%9C%9F%E4%B8%8E%E6%B5%81%E7%A8%8B%E7%AE%A1%E7%90%86.pdf',
  'knowledge_cat_8':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-08_%E5%AE%A4%E5%86%85%E8%AE%BE%E8%AE%A1%E4%B8%8E%E7%A9%BA%E9%97%B4%E8%A7%84%E5%88%92.pdf',
  'knowledge_cat_9':  OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-09_%E8%A3%85%E4%BF%AE%E9%A3%8E%E6%A0%BC%E4%B8%8E%E8%BD%AF%E8%A3%85%E6%90%AD%E9%85%8D.pdf',
  'knowledge_cat_10': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-10_%E5%AE%A4%E5%86%85%E7%8E%AF%E5%A2%83%E4%B8%8E%E5%81%A5%E5%BA%B7.pdf',
  'knowledge_cat_11': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-11_%E8%80%81%E6%88%BF%E7%BF%BB%E6%96%B0%E4%B8%8E%E5%B1%80%E9%83%A8%E6%94%B9%E9%80%A0.pdf',
  'knowledge_cat_12': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-12_%E6%99%BA%E8%83%BD%E5%AE%B6%E5%B1%85%E4%B8%8E%E8%AE%BE%E5%A4%87%E9%80%89%E8%B4%AD.pdf',
  'knowledge_cat_13': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-13_%E5%8E%BB%E5%AE%B6%E5%8A%A1%E5%8C%96%E5%85%8D%E6%89%93%E7%90%86%E8%A3%85%E4%BF%AE.pdf',
  'knowledge_cat_14': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-14_%E8%A3%85%E4%BF%AE%E7%BF%BB%E8%BD%A6%E9%81%BF%E5%9D%91.pdf',
  'knowledge_cat_15': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-15_%E8%A3%85%E4%BF%AE%E5%89%8D%E5%BF%85%E4%B9%B0%E7%89%A9%E5%93%81%E6%B8%85%E5%8D%95.pdf',
  'knowledge_cat_16': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-16_%E4%B8%8D%E5%90%8C%E5%AE%B6%E5%BA%AD%E7%BB%93%E6%9E%84%E8%A3%85%E4%BF%AE%E5%B7%AE%E5%BC%82%E5%8C%96%E6%96%B9%E6%A1%88.pdf',
  'knowledge_cat_17': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-17_%E6%96%BD%E5%B7%A5%E6%B5%81%E7%A8%8B%E4%B8%8E%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf',
  'knowledge_cat_18': OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-18_%E8%BD%AF%E8%A3%85%E9%87%87%E8%B4%AD%E6%B8%85%E5%8D%95.pdf',
  'knowledge_all':    OSS_BASE + '%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-%E5%85%A8%E7%9F%A5%E8%AF%86%E5%BA%93%E5%90%88%E9%9B%86.pdf'
};

/**
 * 按 categoryId 取 PDF 在线阅读 URL
 * @param {number} categoryId 1-18；0 表示全库合集
 */
function getPdfUrlByCategoryId(categoryId) {
  var key = categoryId === 0 ? 'knowledge_all' : ('knowledge_cat_' + categoryId);
  return PDF_URL_MAP[key] || '';
}

/**
 * 按 productId 取 PDF 在线阅读 URL
 */
function getPdfUrlByProductId(productId) {
  return PDF_URL_MAP[productId] || '';
}

module.exports = {
  PDF_URL_MAP: PDF_URL_MAP,
  getPdfUrlByCategoryId: getPdfUrlByCategoryId,
  getPdfUrlByProductId: getPdfUrlByProductId
};
