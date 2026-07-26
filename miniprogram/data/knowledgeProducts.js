/**
 * 知识库下载商品定义
 * price: 价格（元），0 = 免费
 * unlock: 'paid_only'（仅付费）/ 'free'（免费）
 */
var products = [
  { id: 'knowledge_cat_1', name: '工种验收标准完整资料', desc: '24工种139项验收标准+避坑要点', categoryId: 1, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_trade_all', name: '全工种验收合集', desc: '24工种139项验收标准+避坑要点，一站式下载', categoryId: 1, price: 29.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_2', name: '装修标准规范完整资料', desc: '8项国标/行标查询与解读', categoryId: 2, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_3', name: '装修前期规划完整资料', desc: '需求梳理/方式选择/验房指南', categoryId: 3, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_4', name: '合同与法律保障完整资料', desc: '报价/合同/增项/质保/维权', categoryId: 4, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_5', name: '预算与成本控制完整资料', desc: '费用构成/超支陷阱/省钱红线', categoryId: 5, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_6', name: '材料选购指南完整资料', desc: '水管/电线/防水/瓷砖/板材', categoryId: 6, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_7', name: '工期与流程管理完整资料', desc: '八大阶段/工序衔接/延误防范', categoryId: 7, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_8', name: '设计与空间规划完整资料', desc: '动线/收纳/灯光/小户型', categoryId: 8, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_9', name: '风格与软装搭配完整资料', desc: '8种主流风格/软装搭配', categoryId: 9, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_10', name: '室内环境与健康完整资料', desc: '甲醛/TVOC/通风/检测', categoryId: 10, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_11', name: '老房翻新与改造完整资料', desc: '评估/承重墙/水电重做', categoryId: 11, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_12', name: '智能家居与设备完整资料', desc: '协议/布线/照明/安防/厨电', categoryId: 12, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_13', name: '去家务化装修完整资料', desc: '壁挂卫浴/防污材质/易洁设计', categoryId: 13, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_14', name: '装修翻车避坑完整资料', desc: '网红设计陷阱辨析', categoryId: 14, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_15', name: '装修前必买清单完整资料', desc: '各阶段必买物品与工具', categoryId: 15, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_16', name: '家庭结构差异方案完整资料', desc: '独居/有娃/养宠/三代同堂', categoryId: 16, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_17', name: '施工流程与验收完整资料', desc: '4种类型35+子阶段施工要点', categoryId: 17, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_cat_18', name: '软装采购清单完整资料', desc: '6大空间31项软装物品', categoryId: 18, price: 9.9, unlock: 'paid_only' },
  { id: 'knowledge_all', name: '全知识库合集', desc: '18大类全部资料，一站式下载', categoryId: 0, price: 49.9, unlock: 'paid_only' }
];

products.getProductByCategory = function (categoryId) {
  for (var i = 0; i < products.length; i++) {
    if (products[i].categoryId === categoryId) return products[i];
  }
  return null;
};

products.getProductById = function (id) {
  for (var i = 0; i < products.length; i++) {
    if (products[i].id === id) return products[i];
  }
  return null;
};

module.exports = products;
