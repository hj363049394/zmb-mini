const cloud = require("wx-server-sdk");
const { Lunar, Solar } = require("lunar-javascript");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/**
 * 黄历数据查询云函数（V2 - lunar-javascript 引擎）
 *
 * V1 版本因农历数据表错误（误用 1900-1906 年数据表 + 基准日偏差 30 天），
 * 导致农历/干支/宜忌全部失准（用户反馈 2026-10-28 农历错误）。
 * V2 改用 lunar-javascript 成熟历算库，自测锚点：
 *   2026-02-17 = 丙午年正月初一 ✓
 *   2025-07-25 = 乙巳年闰六月初一 ✓
 *   2026-10-28 = 丙午年九月十九 日干支乙亥 ✓
 *
 * 接口保持 V1 签名不变：
 *   action=query              查询单日详情（宜忌/吉时/冲煞/是否节点吉日）
 *   action=recentAuspicious   未来 N 天内找某节点吉日（最多5个）
 *   action=checkClash         查询某日与家庭成员生肖冲煞
 */

// ========== 装修节点对应的宜忌关键词映射 ==========
// 注意：lunar-javascript 的宜忌词表与传统黄历一致，以下关键词均为其子集
var nodeKeywords = {
  '开工': {
    focus: ['动土', '修造', '起基', '开光', '解除'],
    avoid: ['破土', '安葬', '行丧']
  },
  '水电开工': {
    focus: ['修造', '动土', '安机械', '穿井', '开渠'],
    avoid: ['掘井', '破土']
  },
  '安装开工': {
    focus: ['安床', '安机械', '安门', '安灶', '修造', '入宅'],
    avoid: ['移徙', '出火']
  },
  '竣工': {
    focus: ['修造', '安门', '安床', '入宅', '开光', '解除'],
    avoid: ['动土', '破土']
  },
  '入住': {
    focus: ['入宅', '移徙', '安床', '开光', '祈福', '祭祀'],
    avoid: ['动土', '修造', '破土']
  }
};

// 十二时辰（展示用）
var shiChen = [
  { name: '子时', range: '23:00-01:00', icon: '🌙' },
  { name: '丑时', range: '01:00-03:00', icon: '🌙' },
  { name: '寅时', range: '03:00-05:00', icon: '🌅' },
  { name: '卯时', range: '05:00-07:00', icon: '🌅' },
  { name: '辰时', range: '07:00-09:00', icon: '☀️' },
  { name: '巳时', range: '09:00-11:00', icon: '☀️' },
  { name: '午时', range: '11:00-13:00', icon: '🌞' },
  { name: '未时', range: '13:00-15:00', icon: '🌞' },
  { name: '申时', range: '15:00-17:00', icon: '🌤️' },
  { name: '酉时', range: '17:00-19:00', icon: '🌤️' },
  { name: '戌时', range: '19:00-21:00', icon: '🌙' },
  { name: '亥时', range: '21:00-23:00', icon: '🌙' }
];

// ========== 地支六冲映射表 ==========
// 子午冲、丑未冲、寅申冲、卯酉冲、辰戌冲、巳亥冲
var clashMap = {
  0: 6, 1: 7, 2: 8, 3: 9, 4: 10, 5: 11,
  6: 0, 7: 1, 8: 2, 9: 3, 10: 4, 11: 5
};

// 生肖名称映射
var zodiacNames = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 地支索引（用于冲煞计算）
var diZhi = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

// 检查日地支与家庭成员生肖的冲煞关系
function checkClash(dayZhiIdx, familyMembers) {
  if (!familyMembers || !Array.isArray(familyMembers) || familyMembers.length === 0) {
    return [];
  }

  var clashZhiIdx = clashMap[dayZhiIdx];
  var clashList = [];

  familyMembers.forEach(function (member) {
    if (member && typeof member.zodiacIndex === 'number' && member.zodiacIndex === clashZhiIdx) {
      clashList.push({
        role: member.role || '成员',
        zodiac: member.zodiac || zodiacNames[member.zodiacIndex],
        zodiacIndex: member.zodiacIndex
      });
    }
  });

  return clashList;
}

// ========== 吉时计算 ==========
// 依据日干支推算吉时（传统"日禄吉时"歌诀简化：甲子旬吉时取辰巳等）
// V2 保留 V1 的吉时映射表（该表为传统时辰吉凶歌诀的简化版，非本次农历错误源头），
// 后续如需更精细可切换 lunar-javascript 的 getDayJiShen/getDayXiongShen 体系

var jiShiZhiMap = {
  0: [4, 5, 7, 10],     // 甲日：辰巳未戌
  1: [4, 5, 7, 10],     // 乙日
  2: [3, 4, 7, 9],      // 丙日：卯辰未酉
  3: [3, 4, 7, 9],      // 丁日
  4: [1, 3, 7, 9],      // 戊日：丑卯未酉
  5: [1, 3, 7, 9],      // 己日
  6: [0, 1, 3, 7],      // 庚日：子丑卯未
  7: [0, 1, 3, 7],      // 辛日
  8: [3, 5, 7, 9],      // 壬日：卯巳未酉
  9: [3, 5, 7, 9]       // 癸日
};

var bestZhiMap = {
  0: 4, 1: 5, 2: 4, 3: 3, 4: 3, 5: 1, 6: 1, 7: 0, 8: 3, 9: 5
};

function getJiShi(lunar) {
  // 日干索引：取日干支的天干在十干中的序号
  var dayGZ = lunar.getDayInGanZhi();
  var tianGan = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var dayGanIdx = tianGan.indexOf(dayGZ.charAt(0));
  if (dayGanIdx < 0) dayGanIdx = 0;

  var jiZhiList = jiShiZhiMap[dayGanIdx] || [4, 5, 7, 9];
  var bestZhi = bestZhiMap[dayGanIdx] || 4;

  // 只取白天时辰（寅时到酉时，即5:00-19:00）
  var dayTimeZhi = [2, 3, 4, 5, 6, 7, 8, 9];
  var result = [];

  jiZhiList.forEach(function (zhi) {
    if (dayTimeZhi.indexOf(zhi) >= 0) {
      result.push({
        name: shiChen[zhi].name,
        range: shiChen[zhi].range,
        icon: shiChen[zhi].icon,
        isBest: zhi === bestZhi,
        label: zhi === bestZhi ? '最佳' : '吉'
      });
    }
  });

  // 如果没有白天吉时，取前两个吉时
  if (result.length === 0) {
    jiZhiList.slice(0, 2).forEach(function (zhi) {
      result.push({
        name: shiChen[zhi].name,
        range: shiChen[zhi].range,
        icon: shiChen[zhi].icon,
        isBest: zhi === bestZhi,
        label: zhi === bestZhi ? '最佳' : '吉'
      });
    });
  }

  return result;
}

// ========== 主函数 ==========

function padZero(n) {
  return n < 10 ? '0' + n : '' + n;
}

exports.main = async (event, context) => {
  var { action, date, node, startDate, days, familyMembers } = event;

  switch (action) {
    case 'query':
      return queryDay(date, node, familyMembers);
    case 'recentAuspicious':
      return findRecentAuspicious(startDate || '', days || 30, node || '开工', familyMembers);
    case 'checkClash':
      return checkClashAction(date, familyMembers);
    default:
      return { code: 400, msg: '未知操作' };
  }
};

// 解析 "YYYY-MM-DD" 日期串
function parseDate(dateStr) {
  if (!dateStr) return null;
  var parts = dateStr.split('-');
  var year = parseInt(parts[0]);
  var month = parseInt(parts[1]);
  var day = parseInt(parts[2]);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return { year: year, month: month, day: day };
}

// 检查指定日期与家庭成员的冲煞关系
function checkClashAction(dateStr, familyMembers) {
  var d = parseDate(dateStr);
  if (!d) {
    return { code: 400, msg: '请提供正确的日期参数' };
  }

  var lunar = Lunar.fromDate(new Date(d.year, d.month - 1, d.day));
  var dayZhiIdx = diZhi.indexOf(lunar.getDayZhi());
  var clashList = checkClash(dayZhiIdx, familyMembers);

  return {
    code: 0,
    data: {
      dateStr: dateStr,
      dayZhi: lunar.getDayZhi(),
      dayZhiIndex: dayZhiIdx,
      clashWith: clashList
    }
  };
}

function queryDay(dateStr, node, familyMembers) {
  var d = parseDate(dateStr);
  if (!d) {
    return { code: 400, msg: '请提供正确的日期参数' };
  }

  var solar = Solar.fromYmd(d.year, d.month, d.day);
  var lunar = solar.getLunar();

  // lunar-javascript 宜忌（getDayYi/getDayJi 返回传统黄历宜忌项）
  var yi = lunar.getDayYi();
  var ji = lunar.getDayJi();
  var jianChu = lunar.getZhiXing();
  var dayGZ = lunar.getDayInGanZhi();

  // 根据节点过滤宜忌
  var nodeInfo = nodeKeywords[node] || null;
  var focusItems = [];
  if (nodeInfo) {
    focusItems = yi.filter(function (item) {
      return nodeInfo.focus.indexOf(item) >= 0;
    });
  }

  // 判断是否为该节点的吉日
  var isAuspicious = nodeInfo ? focusItems.length > 0 : false;

  // 星期
  var weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  var weekDay = '周' + weekDays[new Date(d.year, d.month - 1, d.day).getDay()];

  // 计算冲煞关系
  var dayZhiIdx = diZhi.indexOf(lunar.getDayZhi());
  var clashWith = checkClash(dayZhiIdx, familyMembers);

  var jiShi = getJiShi(lunar);

  return {
    code: 0,
    data: {
      solarDate: d.year + '年' + d.month + '月' + d.day + '日',
      weekDay: weekDay,
      // 农历展示：生肖年 + 月日中文（闰月自动带"闰"字）
      lunarDate: '农历' + lunar.getYearShengXiao() + '年 ' + lunar.getMonthInChinese() + '月' + lunar.getDayInChinese(),
      ganZhi: lunar.getMonthInGanZhi() + '月 ' + dayGZ + '日',
      shengXiao: lunar.getYearShengXiao(),
      jianChu: jianChu,
      yi: yi,
      ji: ji,
      jiShi: jiShi,
      focusItems: focusItems,
      isAuspicious: isAuspicious,
      nodeHint: nodeInfo ? '当前节点"' + node + '"关注：' + nodeInfo.focus.slice(0, 3).join('、') : '',
      dayZhi: lunar.getDayZhi(),
      dayZhiIndex: dayZhiIdx,
      clashWith: clashWith
    }
  };
}

function findRecentAuspicious(startDateStr, days, node, familyMembers) {
  var start;
  if (startDateStr) {
    var parts = startDateStr.split('-');
    if (parts.length === 3 && !isNaN(parseInt(parts[0]))) {
      start = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    } else {
      start = new Date();
    }
  } else {
    start = new Date();
  }

  var nodeInfo = nodeKeywords[node] || nodeKeywords['开工'];
  var results = [];
  var count = 0;

  for (var i = 1; i <= days && count < 5; i++) {
    var dt = new Date(start.getTime() + i * 86400000);
    var year = dt.getFullYear();
    var month = dt.getMonth() + 1;
    var day = dt.getDate();

    var solar = Solar.fromYmd(year, month, day);
    var lunar = solar.getLunar();
    var yi = lunar.getDayYi();

    // 检查是否有节点相关的宜项
    var matched = yi.filter(function (item) {
      return nodeInfo.focus.indexOf(item) >= 0;
    });

    if (matched.length >= 2) {
      var weekDays = ['日', '一', '二', '三', '四', '五', '六'];
      var jiShi = getJiShi(lunar);
      var bestShi = null;
      for (var s = 0; s < jiShi.length; s++) {
        if (jiShi[s].isBest) { bestShi = jiShi[s]; break; }
      }

      // 计算冲煞关系
      var dayZhiIdx = diZhi.indexOf(lunar.getDayZhi());
      var clashMembers = checkClash(dayZhiIdx, familyMembers);

      results.push({
        dateStr: year + '-' + padZero(month) + '-' + padZero(day),
        date: month + '月' + day + '日 周' + weekDays[dt.getDay()],
        lunarDate: lunar.getMonthInChinese() + '月' + lunar.getDayInChinese(),
        matched: matched.slice(0, 2),
        bestTime: bestShi ? bestShi.name : '辰时',
        dayZhi: lunar.getDayZhi(),
        dayZhiIndex: dayZhiIdx,
        clashMembers: clashMembers,
        hasClash: clashMembers.length > 0
      });
      count++;
    }
  }

  // 排序：无冲煞的优先
  results.sort(function (a, b) {
    if (a.hasClash === b.hasClash) return 0;
    return a.hasClash ? 1 : -1;
  });

  return {
    code: 0,
    data: results
  };
}
