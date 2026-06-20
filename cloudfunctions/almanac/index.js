const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/**
 * 黄历数据查询云函数
 * 基于传统黄历算法，提供每日宜忌、吉时、农历等信息
 * 支持按装修节点过滤相关宜忌项
 */

// ========== 天干地支基础数据 ==========
var tianGan = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
var diZhi = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
var shengXiao = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 农历月份天数（大月30天，小月29天）
// 2024-2030年农历数据，每bit表示月份大小（1=大月30天，0=小月29天）
// 最低4bit为闰月月份(0=无闰月)，其余从高到低为1-12月
var lunarInfo = [
  0x04bd8, // 2024 闰四月
  0x04ae0, // 2025
  0x0a570, // 2026
  0x054d5, // 2027 闰六月
  0x0d260, // 2028
  0x0d950, // 2029 闰五月
  0x16554, // 2030
];

var lunarYearStart = 2024;

// 装修节点对应的宜忌关键词映射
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

// 十二时辰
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
  0: 6,   // 子(鼠) ↔ 午(马)
  1: 7,   // 丑(牛) ↔ 未(羊)
  2: 8,   // 寅(虎) ↔ 申(猴)
  3: 9,   // 卯(兔) ↔ 酉(鸡)
  4: 10,  // 辰(龙) ↔ 戌(狗)
  5: 11,  // 巳(蛇) ↔ 亥(猪)
  6: 0,   // 午(马) ↔ 子(鼠)
  7: 1,   // 未(羊) ↔ 丑(牛)
  8: 2,   // 申(猴) ↔ 寅(虎)
  9: 3,   // 酉(鸡) ↔ 卯(兔)
  10: 4,  // 戌(狗) ↔ 辰(龙)
  11: 5   // 亥(猪) ↔ 巳(蛇)
};

// 生肖名称映射
var zodiacNames = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 检查日地支与家庭成员生肖的冲煞关系
function checkClash(dayZhiIdx, familyMembers) {
  if (!familyMembers || !Array.isArray(familyMembers) || familyMembers.length === 0) {
    return [];
  }
  
  var clashZhiIdx = clashMap[dayZhiIdx];
  var clashList = [];
  
  familyMembers.forEach(function(member) {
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

// ========== 农历计算 ==========

function lYearDays(y) {
  var i, sum = 348;
  for (i = 0x8000; i > 0x8; i >>= 1) {
    sum += (lunarInfo[y - lunarYearStart] & i) ? 1 : 0;
  }
  return sum + leapDays(y);
}

function leapMonth(y) {
  return lunarInfo[y - lunarYearStart] & 0xf;
}

function leapDays(y) {
  if (leapMonth(y)) {
    return (lunarInfo[y - lunarYearStart] & 0x10000) ? 30 : 29;
  }
  return 0;
}

function monthDays(y, m) {
  return (lunarInfo[y - lunarYearStart] & (0x10000 >> m)) ? 30 : 29;
}

function solar2lunar(yy, mm, dd) {
  var baseDate = new Date(2024, 0, 11); // 2024年正月初一
  var objDate = new Date(yy, mm - 1, dd);
  var offset = Math.floor((objDate - baseDate) / 86400000);

  var year, month, day, isLeap = false;

  // 确定农历年
  for (year = 2024; year < 2031 && offset > 0; year++) {
    var daysInYear = lYearDays(year);
    if (offset < daysInYear) break;
    offset -= daysInYear;
  }

  // 确定农历月
  var leap = leapMonth(year);
  for (month = 1; month < 13 && offset >= 0; month++) {
    var daysInMonth;
    if (leap > 0 && month === (leap + 1) && !isLeap) {
      --month;
      isLeap = true;
      daysInMonth = leapDays(year);
    } else {
      daysInMonth = monthDays(year, month);
    }
    if (isLeap && month === (leap + 1)) { isLeap = false; }
    if (offset < daysInMonth) break;
    offset -= daysInMonth;
  }

  day = offset + 1;

  var monthNames = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  var dayNames = ['', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];

  return {
    year: year,
    month: month,
    day: day,
    isLeap: isLeap,
    monthStr: (isLeap ? '闰' : '') + monthNames[month - 1] + '月',
    dayStr: dayNames[day],
    fullStr: monthNames[month - 1] + '月' + dayNames[day]
  };
}

// ========== 天干地支计算 ==========

function getGanZhi(year, month, day) {
  // 年干支
  var ganIdx = (year - 4) % 10;
  var zhiIdx = (year - 4) % 12;
  var yearGZ = tianGan[ganIdx] + diZhi[zhiIdx];

  // 月干支（简化计算）
  var monthGanIdx = ((year - 4) % 5 * 2 + month) % 10;
  var monthZhiIdx = (month + 1) % 12;
  var monthGZ = tianGan[monthGanIdx] + diZhi[monthZhiIdx];

  // 日干支（基于已知基准推算）
  // 基准：2024年1月1日为甲子日
  var baseDate = new Date(2024, 0, 1);
  var targetDate = new Date(year, month - 1, day);
  var diffDays = Math.floor((targetDate - baseDate) / 86400000);
  var dayGanIdx = diffDays % 10;
  var dayZhiIdx = diffDays % 12;
  if (dayGanIdx < 0) dayGanIdx += 10;
  if (dayZhiIdx < 0) dayZhiIdx += 12;
  var dayGZ = tianGan[dayGanIdx] + diZhi[dayZhiIdx];

  return {
    year: yearGZ,
    month: monthGZ,
    day: dayGZ,
    shengXiao: shengXiao[zhiIdx]
  };
}

// ========== 宜忌生成算法 ==========
// 基于日干支和建除十二值来确定每日宜忌

var jianChuNames = ['建', '除', '满', '平', '定', '执', '破', '危', '成', '收', '开', '闭'];

// 各建除值对应的宜忌
var jianChuYiJi = {
  '建': { yi: ['出行', '上任', '开市', '动土', '开光'], ji: ['安葬', '动土'] },
  '除': { yi: ['祭祀', '祈福', '解除', '沐浴', '求医'], ji: ['出行', '嫁娶'] },
  '满': { yi: ['祭祀', '祈福', '纳采', '开市', '交易'], ji: ['栽种', '动土', '安葬'] },
  '平': { yi: ['修造', '涂泥', '平道'], ji: ['嫁娶', '开市', '出行'] },
  '定': { yi: ['嫁娶', '开市', '安床', '入宅', '纳采'], ji: ['诉讼', '出行'] },
  '执': { yi: ['祭祀', '捕捉', '打猎'], ji: ['修造', '动土', '嫁娶'] },
  '破': { yi: ['求医', '破屋', '坏垣'], ji: ['嫁娶', '开市', '修造', '动土', '安葬'] },
  '危': { yi: ['祭祀', '祈福', '安床', '纳采'], ji: ['出行', '登高', '动土'] },
  '成': { yi: ['嫁娶', '开市', '交易', '纳采', '安床', '入宅', '修造', '动土', '安门'], ji: ['诉讼'] },
  '收': { yi: ['纳财', '求财', '捕捉', '入宅'], ji: ['开市', '出行', '安葬'] },
  '开': { yi: ['开市', '开光', '出行', '修造', '动土', '起基', '安门', '安床', '入宅'], ji: ['安葬'] },
  '闭': { yi: ['安葬', '收藏', '筑堤'], ji: ['开市', '出行', '修造', '动土'] }
};

// 日干支与建除值的对应关系
function getJianChu(dayZhiIdx, monthZhiIdx) {
  // 建除值 = (日支序号 - 月支序号 + 12) % 12
  return jianChuNames[(dayZhiIdx - monthZhiIdx + 12) % 12];
}

// 额外的日干支相关宜忌
var ganZhiExtraYiJi = {
  // 天干相关
  '甲': { yi: ['修造', '动土'], ji: [] },
  '乙': { yi: ['修造', '栽种'], ji: [] },
  '丙': { yi: ['修造', '安门'], ji: ['动土'] },
  '丁': { yi: ['修造'], ji: ['动土'] },
  '戊': { yi: ['修造', '动土', '起基'], ji: [] },
  '己': { yi: ['修造', '安床'], ji: ['动土'] },
  '庚': { yi: ['修造', '安机械'], ji: ['动土'] },
  '辛': { yi: ['修造', '安床'], ji: [] },
  '壬': { yi: ['安床', '安灶'], ji: ['修造'] },
  '癸': { yi: ['安床'], ji: ['修造', '动土'] },
  // 地支相关
  '子': { yi: ['安床', '安灶'], ji: [] },
  '丑': { yi: ['修造', '安床'], ji: [] },
  '寅': { yi: ['动土', '修造', '起基'], ji: [] },
  '卯': { yi: ['修造', '安门'], ji: [] },
  '辰': { yi: ['修造', '动土', '起基'], ji: [] },
  '巳': { yi: ['修造', '安灶'], ji: [] },
  '午': { yi: ['修造', '安门'], ji: ['动土'] },
  '未': { yi: ['修造', '安床'], ji: [] },
  '申': { yi: ['安机械', '修造'], ji: [] },
  '酉': { yi: ['修造', '安灶'], ji: [] },
  '戌': { yi: ['修造', '安门'], ji: [] },
  '亥': { yi: ['安床', '安灶'], ji: ['动土'] }
};

function generateYiJi(year, month, day) {
  var ganZhi = getGanZhi(year, month, day);
  var dayGanIdx = tianGan.indexOf(ganZhi.day.charAt(0));
  var dayZhiIdx = diZhi.indexOf(ganZhi.day.charAt(1));
  var monthZhiIdx = (month + 1) % 12;

  // 获取建除值
  var jianChu = getJianChu(dayZhiIdx, monthZhiIdx);
  var baseYiJi = jianChuYiJi[jianChu] || { yi: [], ji: [] };

  // 合并天干地支额外宜忌
  var dayGan = ganZhi.day.charAt(0);
  var dayZhi = ganZhi.day.charAt(1);
  var extra = ganZhiExtraYiJi[dayGan] || { yi: [], ji: [] };
  var extraZhi = ganZhiExtraYiJi[dayZhi] || { yi: [], ji: [] };

  var yiSet = {};
  var jiSet = {};

  baseYiJi.yi.forEach(function (item) { yiSet[item] = true; });
  baseYiJi.ji.forEach(function (item) { jiSet[item] = true; });
  extra.yi.forEach(function (item) { yiSet[item] = true; });
  extra.ji.forEach(function (item) { jiSet[item] = true; });
  extraZhi.yi.forEach(function (item) { yiSet[item] = true; });
  extraZhi.ji.forEach(function (item) { jiSet[item] = true; });

  // 宜忌互斥：如果同时在宜和忌中，取忌
  Object.keys(yiSet).forEach(function (key) {
    if (jiSet[key]) delete yiSet[key];
  });

  return {
    yi: Object.keys(yiSet),
    ji: Object.keys(jiSet),
    jianChu: jianChu
  };
}

// ========== 吉时计算 ==========

function getJiShi(year, month, day) {
  var ganZhi = getGanZhi(year, month, day);
  var dayGanIdx = tianGan.indexOf(ganZhi.day.charAt(0));

  // 日干决定吉时（青龙明堂等十二神）
  // 简化算法：根据日干确定吉时地支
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
    0: 4,  // 甲日最佳：辰时
    1: 5,  // 乙日最佳：巳时
    2: 4,  // 丙日最佳：辰时
    3: 3,  // 丁日最佳：卯时
    4: 3,  // 戊日最佳：卯时
    5: 1,  // 己日最佳：丑时
    6: 1,  // 庚日最佳：丑时
    7: 0,  // 辛日最佳：子时
    8: 3,  // 壬日最佳：卯时
    9: 5   // 癸日最佳：巳时
  };

  var jiZhiList = jiShiZhiMap[dayGanIdx] || [4, 5, 7, 9];
  var bestZhi = bestZhiMap[dayGanIdx] || 4;

  // 只取白天时辰（寅时到酉时，即5:00-19:00）
  var dayTimeZhi = [2, 3, 4, 5, 6, 7, 8, 9]; // 寅卯辰巳午未申酉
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

  // 如果没有白天吉时，取第一个吉时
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

// 检查指定日期与家庭成员的冲煞关系
function checkClashAction(dateStr, familyMembers) {
  if (!dateStr) {
    return { code: 400, msg: '请提供日期参数' };
  }

  var parts = dateStr.split('-');
  var year = parseInt(parts[0]);
  var month = parseInt(parts[1]);
  var day = parseInt(parts[2]);

  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    return { code: 400, msg: '日期格式错误' };
  }

  var ganZhi = getGanZhi(year, month, day);
  var dayZhiIdx = diZhi.indexOf(ganZhi.day.charAt(1));
  var clashList = checkClash(dayZhiIdx, familyMembers);

  return {
    code: 0,
    data: {
      dateStr: dateStr,
      dayZhi: ganZhi.day.charAt(1),
      dayZhiIndex: dayZhiIdx,
      clashWith: clashList
    }
  };
}

function queryDay(dateStr, node, familyMembers) {
  if (!dateStr) {
    return { code: 400, msg: '请提供日期参数' };
  }

  var parts = dateStr.split('-');
  var year = parseInt(parts[0]);
  var month = parseInt(parts[1]);
  var day = parseInt(parts[2]);

  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    return { code: 400, msg: '日期格式错误' };
  }

  var lunar = solar2lunar(year, month, day);
  var ganZhi = getGanZhi(year, month, day);
  var yiJi = generateYiJi(year, month, day);
  var jiShi = getJiShi(year, month, day);

  // 根据节点过滤宜忌
  var nodeInfo = nodeKeywords[node] || null;
  var focusItems = [];
  if (nodeInfo) {
    focusItems = yiJi.yi.filter(function (item) {
      return nodeInfo.focus.indexOf(item) >= 0;
    });
  }

  // 判断是否为该节点的吉日
  var isAuspicious = false;
  if (nodeInfo) {
    isAuspicious = focusItems.length > 0;
  }

  // 星期
  var weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  var weekDay = '周' + weekDays[new Date(year, month - 1, day).getDay()];

  // 计算冲煞关系
  var dayZhiIdx = diZhi.indexOf(ganZhi.day.charAt(1));
  var clashWith = checkClash(dayZhiIdx, familyMembers);

  return {
    code: 0,
    data: {
      solarDate: year + '年' + month + '月' + day + '日',
      weekDay: weekDay,
      lunarDate: '农历' + ganZhi.year + '年 ' + lunar.fullStr,
      ganZhi: ganZhi.month + '月 ' + ganZhi.day + '日',
      shengXiao: ganZhi.shengXiao,
      jianChu: yiJi.jianChu,
      yi: yiJi.yi,
      ji: yiJi.ji,
      jiShi: jiShi,
      focusItems: focusItems,
      isAuspicious: isAuspicious,
      nodeHint: nodeInfo ? '当前节点"' + node + '"关注：' + nodeInfo.focus.slice(0, 3).join('、') : '',
      dayZhi: ganZhi.day.charAt(1),
      dayZhiIndex: dayZhiIdx,
      clashWith: clashWith
    }
  };
}

function findRecentAuspicious(startDateStr, days, node, familyMembers) {
  var start;
  if (startDateStr) {
    start = new Date(startDateStr);
  } else {
    start = new Date();
  }

  var nodeInfo = nodeKeywords[node] || nodeKeywords['开工'];
  var results = [];
  var count = 0;

  for (var i = 1; i <= days && count < 5; i++) {
    var d = new Date(start.getTime() + i * 86400000);
    var year = d.getFullYear();
    var month = d.getMonth() + 1;
    var day = d.getDate();

    var yiJi = generateYiJi(year, month, day);
    var lunar = solar2lunar(year, month, day);

    // 检查是否有节点相关的宜项
    var matched = yiJi.yi.filter(function (item) {
      return nodeInfo.focus.indexOf(item) >= 0;
    });

    if (matched.length >= 2) {
      var weekDays = ['日', '一', '二', '三', '四', '五', '六'];
      var jiShi = getJiShi(year, month, day);
      var bestShi = jiShi.find(function (s) { return s.isBest; }) || jiShi[0];

      // 计算冲煞关系
      var ganZhi = getGanZhi(year, month, day);
      var dayZhiIdx = diZhi.indexOf(ganZhi.day.charAt(1));
      var clashMembers = checkClash(dayZhiIdx, familyMembers);

      results.push({
        dateStr: year + '-' + padZero(month) + '-' + padZero(day),
        date: month + '月' + day + '日 周' + weekDays[d.getDay()],
        lunarDate: lunar.fullStr,
        matched: matched.slice(0, 2),
        bestTime: bestShi ? bestShi.name : '辰时',
        dayZhi: ganZhi.day.charAt(1),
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
