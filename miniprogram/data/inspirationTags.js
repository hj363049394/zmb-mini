// 灵感图标签推荐数据 — 按子阶段 id 预设常用标签
// 用户上传灵感图时可从推荐标签快速选择，也可自由输入
// 标签用于列表页筛选，与阶段筛选叠加（AND 逻辑）

var TAG_SUGGESTIONS = {
  // 开工准备
  sub_yf: ['验房要点', '户型分析', '采光通风', '承重墙', '层高'],
  sub_sj: ['户型改造', '动线设计', '收纳规划', '风格定位', '色彩搭配'],
  sub_wyb: ['物业规定', '装修许可', '垃圾清运'],

  // 水电瓦工
  sub_cj: ['拆改方案', '砌墙位置', '门洞调整', '垃圾清运'],
  sub_sd: ['管线布局', '开关插座', '灯具选择', '水管走线', '强弱电', '网络布线'],
  sub_fc: ['封窗方案', '断桥铝', '隔音', '阳台改造'],
  sub_fs: ['防水工艺', '闭水试验', '卫生间防水', '厨房防水'],
  sub_blg: ['隔音包管', '瓷砖包管', '红砖包管'],
  sub_wg: ['瓷砖选择', '铺贴方式', '对缝工艺', '阳角处理', '地漏安装'],
  sub_cts: ['窗台石', '门槛石', '材质选择'],
  sub_mf: ['美缝颜色', '环氧彩砂', '美缝时机'],

  // 木工油漆
  sub_mg: ['吊顶设计', '石膏板', '窗帘盒', '龙骨', '定制柜'],
  sub_yq: ['乳胶漆', '墙面色彩', '腻子工艺', '墙布', '艺术漆'],

  // 主材安装
  sub_za: ['厨房橱柜', '卫生间洁具', '门窗安装', '卫浴五金'],
  sub_diban: ['地板选择', '铺装方式', '踢脚线', '地砖'],
  sub_deng: ['主灯', '筒灯射灯', '灯带', '开关面板'],
  sub_closet: ['衣柜', '书柜', '鞋柜', '收纳定制'],

  // 软装入住
  sub_rz: ['家具', '窗帘', '地毯', '装饰画', '绿植', '软装搭配'],

  // 二手房特有
  sub_cj2: ['拆旧方案', '保护措施', '垃圾清运'],
  sub_hc: ['换窗', '阳台改造', '隔音'],
  sub_qm: ['墙面铲除', '基层处理'],

  // 通用默认（未匹配到子阶段时）
  _default: ['色彩搭配', '收纳规划', '风格定位', '材质选择', '工艺细节']
};

var MAX_TAGS = 5;

// 获取子阶段的推荐标签
function getTagsBySubStage(subStageId) {
  if (!subStageId) return TAG_SUGGESTIONS._default.slice();
  var tags = TAG_SUGGESTIONS[subStageId];
  if (tags && tags.length) return tags.slice();
  return TAG_SUGGESTIONS._default.slice();
}

module.exports = {
  TAG_SUGGESTIONS: TAG_SUGGESTIONS,
  MAX_TAGS: MAX_TAGS,
  getTagsBySubStage: getTagsBySubStage
};
