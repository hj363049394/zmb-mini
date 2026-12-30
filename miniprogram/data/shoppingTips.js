// 采购要点汇总导出：合并 part1（硬装21类）+ part2（软装17类）
var tips = {};
Object.assign(tips, require('./shoppingTips.part1.js'));
Object.assign(tips, require('./shoppingTips.part2.js'));

function getTips(cat) {
  return tips[cat] || null;
}

function hasTips(cat) {
  return !!tips[cat];
}

module.exports = {
  getTips: getTips,
  hasTips: hasTips
};
