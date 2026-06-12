const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const trades = [
    "水电", "防水", "瓦工", "木工", "油漆",
    "安装", "设计", "拆改", "软装", "其他"
  ];
  const categories = ["主材", "辅材", "人工", "其他"];
  const houseAges = ["新房", "5年内", "10年内", "老房"];
  const tiers = ["简装", "精装", "豪装"];

  return {
    code: 0,
    trades,
    categories,
    houseAges,
    tiers,
  };
};
