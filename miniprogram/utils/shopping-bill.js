// 采购清单联动工具：买好勾选 + 待办同步 + 软装清单联动 + 记账生成
// 清单面板与详情页共用，保证两端行为一致
// 记账联动：勾「买好」时录入实花金额 → 生成一条 bookkeeping 支出记录（留空只标记，费用算在装修款里）
// 软装联动：带 sf 映射的类别勾选后，软装清单对应物品自动标记完成（单向，避免双向打架）
var stagesData = require('../data/stages.js');
var shoppingData = require('../data/shoppingData.js');

// 类别 ↔ 待办「购买材料」项映射（checkKey=未开始子阶段虚拟项；keywords=已开始子阶段真实待办标题匹配）
var CAT_TODO_MAP = {
  '电线':       { checkKeys: ['sub_cj_next_prepare_3', 'sub_cj_next_prepare_4', 'sub_cj_next_prepare_5'], keywords: ['铜线'] },
  'PVC线管':    { checkKeys: ['sub_cj_next_prepare_2'], keywords: ['线管'] },
  'PPR水管':    { checkKeys: ['sub_cj_next_prepare_6'], keywords: ['PPR'] },
  '空开漏保':    { checkKeys: ['sub_cj_next_prepare_7'], keywords: ['空开'] },
  '86暗盒':     { checkKeys: ['sub_cj_next_prepare_8'], keywords: ['暗盒'] },
  '防水涂料':    { checkKeys: ['sub_sd_next_prepare_2', 'sub_fc_next_prepare_2'], keywords: ['防水涂料'] },
  '地漏':       { checkKeys: ['sub_sd_next_prepare_4'], keywords: ['地漏'] },
  '角阀':       { checkKeys: ['sub_fs_next_prepare_5'], keywords: ['角阀'] },
  '阳角线':     { checkKeys: ['sub_fs_next_prepare_4'], keywords: ['阳角线'] },
  '开关插座面板': { checkKeys: [], keywords: ['开关插座'] },
  '灯具':       { checkKeys: [], keywords: ['灯具'] },
  '马桶':       { checkKeys: [], keywords: ['马桶'] },
  '花洒':       { checkKeys: [], keywords: ['花洒'] },
  '浴霸':       { checkKeys: [], keywords: ['浴霸'] },
  '冰箱':       { checkKeys: [], keywords: ['厨房电器'] },
  '油烟机灶具':  { checkKeys: [], keywords: ['厨房电器'] },
  '洗碗机':     { checkKeys: [], keywords: ['厨房电器'] },
  '烤箱/蒸箱':  { checkKeys: [], keywords: ['厨房电器'] },
  '垃圾处理器':  { checkKeys: [], keywords: ['厨房电器'] },
  '微波炉':     { checkKeys: [], keywords: ['厨房电器'] },
  '净水器':     { checkKeys: [], keywords: ['厨房电器'] }
};

function _today() {
  var n = new Date();
  return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
}

// ===== 买好勾选 =====

function isChecked(cat) {
  return (wx.getStorageSync('shopping_checked') || []).indexOf(cat) !== -1;
}

// 同步勾掉待办对应「购买材料」虚拟项，返回同步条数
function _syncTodos(cat) {
  var mapping = CAT_TODO_MAP[cat];
  if (!mapping || !mapping.checkKeys.length) return 0;
  var checkStatus = wx.getStorageSync('todoCheckStatus') || {};
  var syncing = 0;
  mapping.checkKeys.forEach(function (key) {
    if (!checkStatus[key]) {
      checkStatus[key] = true;
      syncing++;
    }
  });
  if (syncing) {
    wx.setStorageSync('todoCheckStatus', checkStatus);
    getApp().pushAllToCloud();
  }
  return syncing;
}

// 采购阶段名 → 记账系统阶段名的桥接（系统名：水电瓦工/木工油漆/主材安装/软装入住）
// 先按「包含」匹配，再走这里的关键词兜底（防水/美缝归瓦工，安装收尾归主材安装）
var STAGE_BILL_FALLBACK = {
  '防水': '瓦工',
  '美缝': '瓦工',
  '安装收尾': '安装'
};

function _resolveBillStage(stageName) {
  var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
  var stages = stagesData.getStages(typePrefix);
  var tryNames = [stageName];
  if (STAGE_BILL_FALLBACK[stageName]) tryNames.push(STAGE_BILL_FALLBACK[stageName]);
  for (var i = 0; i < tryNames.length; i++) {
    for (var j = 0; j < stages.length; j++) {
      if (stages[j].name.indexOf(tryNames[i]) !== -1) {
        return { name: stages[j].name, id: stages[j].id };
      }
    }
  }
  return { name: stageName, id: '' };
}

// 生成并保存一条记账支出（云端优先，本地兜底，与记账页 add.js 同一数据结构）
// 软装关联类别带 sfItemId，软装清单页的花费聚合自动识别
function _saveBillRecord(cat, amount) {
  var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
  var billStage = _resolveBillStage((shoppingData.categories[cat] && shoppingData.categories[cat].stage) || '其他');
  var sfId = getSfItemId(cat);
  var record = {
    id: 'book_' + Date.now(),
    amount: amount,
    stage: billStage.name,
    stage_id: billStage.id,
    category: cat,
    sub_stage_id: '',
    date: _today(),
    note: cat + '（采购清单自动记账）',
    sfItemId: sfId,
    images: [],
    created_at: new Date().toISOString()
  };
  var app = getApp();
  var openid = app.globalData && app.globalData.openid;
  if (openid && app.globalData.cloudAvailable !== false) {
    app.callCloudFunction('bookkeeping', {
      type: 'add',
      openid: openid,
      amount: record.amount,
      stage: record.stage,
      stage_id: record.stage_id,
      category: record.category,
      sub_stage_id: record.sub_stage_id,
      date: record.date,
      note: record.note,
      images: record.images,
      sfItemId: record.sfItemId
    }).then(function (res) {
      if (res && res.code === 0) record._id = res.record_id;
      _saveLocal(typePrefix, record);
    }).catch(function () {
      _saveLocal(typePrefix, record);
    });
  } else {
    _saveLocal(typePrefix, record);
  }
}

function _saveLocal(typePrefix, record) {
  var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
  records.unshift(record);
  wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);
}

// 类别的软装物品ID（categories[cat].sf），软装联动用
function getSfItemId(cat) {
  return (shoppingData.categories[cat] && shoppingData.categories[cat].sf) || '';
}

// 采购清单勾「买好」→ 同步软装清单物品完成（单向：采购→软装；软装完成态反向展示由视图推导）
function _syncSoftFurnishing(cat) {
  var sfId = getSfItemId(cat);
  if (!sfId) return false;
  var completed = wx.getStorageSync('sf_completed_items') || [];
  if (completed.indexOf(sfId) !== -1) return false;
  completed.push(sfId);
  wx.setStorageSync('sf_completed_items', completed);
  return true;
}

// 勾选买好：checked 存储 + 待办同步 + 软装联动 + 记账（amount>0 时生成支出）
// 返回 { syncing, billSaved, sfSynced } 供调用方提示
function checkCategory(cat, amount) {
  var checked = wx.getStorageSync('shopping_checked') || [];
  if (checked.indexOf(cat) === -1) checked.push(cat);
  wx.setStorageSync('shopping_checked', checked);
  var syncing = _syncTodos(cat);
  var sfSynced = _syncSoftFurnishing(cat);
  var billSaved = false;
  var amt = Number(amount) || 0;
  if (amt > 0) {
    _saveBillRecord(cat, amt);
    billSaved = true;
  }
  return { syncing: syncing, billSaved: billSaved, sfSynced: sfSynced };
}

// 取消买好（联动状态保留：软装完成/已记账不回滚，避免误触清状态）
function uncheckCategory(cat) {
  var checked = wx.getStorageSync('shopping_checked') || [];
  var idx = checked.indexOf(cat);
  if (idx !== -1) checked.splice(idx, 1);
  wx.setStorageSync('shopping_checked', checked);
}

module.exports = {
  CAT_TODO_MAP: CAT_TODO_MAP,
  getSfItemId: getSfItemId,
  isChecked: isChecked,
  checkCategory: checkCategory,
  uncheckCategory: uncheckCategory
};
