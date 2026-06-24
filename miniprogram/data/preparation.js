// 前期准备阶段数据
// 参照PRD 3.2.6.3 准备清单数据结构
module.exports = {
  // 子阶段数据
  subStages: {
    sub_yf: {
      id: 'sub_yf',
      name: '精细验房',
      icon: '🔍',
      items: [
        { id: 'yf_01', name: '检查墙面空鼓裂缝', desc: '用空鼓锤敲击墙面，标记空鼓位置' },
        { id: 'yf_02', name: '检查门窗密封性', desc: '关上门窗，检查是否有缝隙、漏风' },
        { id: 'yf_03', name: '检查排水管道', desc: '往每个排水口倒水，检查是否通畅' },
        { id: 'yf_04', name: '检查电路通电', desc: '带个充电器测试每个插座是否通电' },
        { id: 'yf_05', name: '测量房屋实际面积', desc: '用卷尺测量各房间实际面积，与合同对比' },
        { id: 'yf_06', name: '拍照留底', desc: '对每个房间、每个角落拍照，作为原始状态记录' }
      ]
    },
    sub_sj: {
      id: 'sub_sj',
      name: '设计方案确认',
      icon: '📐',
      items: [
        { id: 'sj_01', name: '确认平面布局方案', desc: '与设计师确认房间功能分区和动线' },
        { id: 'sj_02', name: '确认水电点位图', desc: '确认每个开关插座、水龙头的位置' },
        { id: 'sj_03', name: '确认吊顶/柜体方案', desc: '确认吊顶高度、柜体尺寸和材质' },
        { id: 'sj_04', name: '确认材料清单和预算', desc: '核对主材品牌、型号、数量和单价' },
        { id: 'sj_05', name: '签订施工合同', desc: '确认工期、付款节点、增项条款' }
      ]
    },
    sub_wyb: {
      id: 'sub_wyb',
      name: '物业报备',
      icon: '📝',
      items: [
        { id: 'wy_01', name: '办理装修许可证', desc: '带身份证、房产证到物业办理' },
        { id: 'wy_02', name: '缴纳装修押金', desc: '一般2000-5000元，完工后退还' },
        { id: 'wy_03', name: '确认施工时间规定', desc: '了解允许施工的时间段' },
        { id: 'wy_04', name: '确认垃圾堆放点', desc: '了解装修垃圾的指定堆放位置' }
      ]
    }
  },

  // 下一步准备（基础工程）
  nextPreparations: [
    '提前了解水电验收要点',
    '收集水电灵感图',
    '开始收集水电工人信息'
  ],

  // 获取子阶段列表（带状态）
  getSubStagesWithStatus: function() {
    var completedItems = wx.getStorageSync('prep_completed_items') || [];
    var result = [];
    var subKeys = ['sub_yf', 'sub_sj', 'sub_wyb'];
    for (var i = 0; i < subKeys.length; i++) {
      var sub = this.subStages[subKeys[i]];
      var items = sub.items.map(function(item) {
        var done = completedItems.indexOf(item.id) !== -1;
        return Object.assign({}, item, { completed: done });
      });
      var completedCount = items.filter(function(it) { return it.completed; }).length;
      var status = 'pending';
      if (completedCount === items.length) {
        status = 'completed';
      } else if (completedCount > 0) {
        status = 'in_progress';
      }
      result.push({
        id: sub.id,
        name: sub.name,
        icon: sub.icon,
        items: items,
        completedCount: completedCount,
        totalCount: items.length,
        status: status
      });
    }
    return result;
  },

  // 切换准备事项完成状态
  toggleItem: function(itemId) {
    var completedItems = wx.getStorageSync('prep_completed_items') || [];
    var idx = completedItems.indexOf(itemId);
    if (idx !== -1) {
      completedItems.splice(idx, 1);
    } else {
      completedItems.push(itemId);
    }
    wx.setStorageSync('prep_completed_items', completedItems);
    // 异步同步到云端
    this.syncToCloud();
    return completedItems;
  },

  // 检查前期准备是否全部完成
  isAllCompleted: function() {
    var subs = this.getSubStagesWithStatus();
    return subs.every(function(sub) { return sub.status === 'completed'; });
  },

  // 同步到云端
  syncToCloud: function() {
    try {
      var app = getApp();
      if (app && app.syncProgressToCloud) {
        app.syncProgressToCloud();
      }
    } catch (e) {
      // app可能未初始化，忽略
    }
  }
};
