/**
 * 工种(Trade) ↔ 阶段(SubStage) 映射表
 *
 * 解决验收清单(checklist.js)与进度时间线(stages.js)数据脱钩的问题
 * 每个验收工种明确关联到 stages.js 中的 stageIndex + subIndex
 */

module.exports = {
  /**
   * 工种 → 阶段位置映射
   *
   * 字段说明：
   * - trade:          验收清单中的工种名（与checklist.js的key一致）
   * - subId:          对应stages.js中的子阶段ID
   * - stageIndex:     所属大阶段索引（0-based, 对应stages数组下标）
   * - subIndex:       在该阶段子阶段数组中的位置（0-based）
   * - hasChecklist:   是否有对应的验收标准数据
   * - note:           补充说明
   */
  map: [
    // ===== Stage1 前期准备 (stageIndex: 0) =====
    {
      trade: '前期准备',
      subId: 'sub_yf',
      stageIndex: 0,
      subIndex: 0,
      hasChecklist: false,
      note: '使用 preparation.js 独立数据，不在主验收清单中',
      checkDataFile: 'preparation.js'
    },

    // ===== Stage2 基础工程 (stageIndex: 1) =====
    // 拆改 - 仅二手房
    {
      trade: '拆改',
      subId: 'sub_cj',
      stageIndex: 1,
      subIndex: 0,
      hasChecklist: false,
      note: 'second_only, 暂无验收标准，V1.4待补充',
      secondOnly: true
    },
    // 水电
    {
      trade: '水电',
      subId: 'sub_sd',
      stageIndex: 1,
      subIndex: 1,
      hasChecklist: true,
      itemCount: 15
    },
    // 封窗 — 通用（毛坯房+二手房都需要），水电后防水前
    {
      trade: '封窗',
      subId: 'sub_fc',
      stageIndex: 1,
      subIndex: 2,
      hasChecklist: true,
      itemCount: 10,
      note: '阳台封闭/换窗，水电后防水前完成'
    },
    // 防水
    {
      trade: '防水',
      subId: 'sub_fs',
      stageIndex: 1,
      subIndex: 3,
      hasChecklist: true,
      itemCount: 10
    },
    // 瓦工
    {
      trade: '瓦工',
      subId: 'sub_wg',
      stageIndex: 1,
      subIndex: 4,
      hasChecklist: true,
      itemCount: 12
    },

    // ===== Stage3 面子工程 (stageIndex: 2) =====
    // 木工（含吊顶）
    {
      trade: '木工',
      subId: 'sub_mg',
      stageIndex: 2,
      subIndex: 0,
      hasChecklist: true,
      itemCount: 10,
      optional: true,
      note: '含吊顶龙骨/石膏板/窗帘盒，行业标准先吊顶再贴砖'
    },
    // 油漆
    {
      trade: '油漆',
      subId: 'sub_yq',
      stageIndex: 2,
      subIndex: 1,
      hasChecklist: true,
      itemCount: 10
    },

    // ===== Stage4 安装工程 (stageIndex: 3) =====
    // 橱柜安装
    {
      trade: '橱柜安装',
      subId: 'sub_cg',
      stageIndex: 3,
      subIndex: 0,
      hasChecklist: true,
      itemCount: 3,
      note: '从原聚合"安装"拆分'
    },
    // 木门安装
    {
      trade: '木门安装',
      subId: 'sub_men',
      stageIndex: 3,
      subIndex: 1,
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 地板安装
    {
      trade: '地板安装',
      subId: 'sub_db',
      stageIndex: 3,
      subIndex: 2,
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 开关插座安装
    {
      trade: '开关插座安装',
      subId: 'sub_kg',
      stageIndex: 3,
      subIndex: 3,
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 灯具安装
    {
      trade: '灯具安装',
      subId: 'sub_dj',
      stageIndex: 3,
      subIndex: 4,
      hasChecklist: true,
      itemCount: 1,
      note: '从原聚合"安装"拆分'
    },
    // 卫浴安装
    {
      trade: '卫浴安装',
      subId: 'sub_wy',
      stageIndex: 3,
      subIndex: 5,
      hasChecklist: true,
      itemCount: 3,
      note: '从原聚合"安装"拆分'
    },
    // 窗帘安装
    {
      trade: '窗帘安装',
      subId: 'sub_cl',
      stageIndex: 3,
      subIndex: 6,
      hasChecklist: true,
      itemCount: 1,
      note: '从原聚合"安装"拆分'
    },

    // ===== Stage5 收尾入住 (stageIndex: 4) =====
    // 保洁
    {
      trade: '保洁',
      subId: 'sub_bj',
      stageIndex: 4,
      subIndex: 0,
      hasChecklist: false,
      note: '暂无验收标准，V1.4待补充'
    },
    // 通风
    {
      trade: '通风',
      subId: 'sub_tf',
      stageIndex: 4,
      subIndex: 1,
      hasChecklist: false,
      note: '暂无验收标准，V1.4待补充'
    },
    // 软装
    {
      trade: '软装',
      subId: 'sub_rz',
      stageIndex: 4,
      subIndex: 2,
      hasChecklist: false,
      note: '暂无验收标准，V1.4待补充'
    }
  ],

  /**
   * 根据当前进度位置，计算每个工种的状态
   *
   * @param {number} currentStageIndex - 当前所在的大阶段索引
   * @param {number} currentSubIndex   - 当前所在的子阶段索引（在当前阶段内的位置）
   * @param {string} decorationType   - 装修类型 ('rough' | 'second')
   * @returns {Object} 以trade为key的状态对象
   *
   * 状态值说明:
   *   'current'     - 当前正在进行的工种，可正常验收
   *   'available'   - 同一阶段内后续工种，可提前验收（施工可能有交叉）
   *   'completed'   - 已完成的工种，可回看历史结果
   *   'locked'      - 尚未到达的阶段，锁定不可操作
   *   'hidden'      - 不应显示（如second_only在毛坯房模式下）
   */
  getTradeStates: function(currentStageIndex, currentSubIndex, decorationType) {
    var self = this;
    var states = {};

    for (var i = 0; i < self.map.length; i++) {
      var item = self.map[i];
      var trade = item.trade;

      // second_only 的工种在毛坯房模式下隐藏
      if (item.secondOnly && decorationType === 'rough') {
        states[trade] = 'hidden';
        continue;
      }

      // 没有验收数据的工种标记为 no_data（显示但不可操作）
      if (!item.hasChecklist) {
        // 收尾入住阶段的工种：如果还没到该阶段则locked，到了则available(但无数据)
        if (item.stageIndex < currentStageIndex) {
          states[trade] = 'completed_no_data';
        } else if (item.stageIndex === currentStageIndex) {
          states[trade] = 'available_no_data';
        } else {
          states[trade] = 'locked_no_data';
        }
        continue;
      }

      // 有验收数据的工种
      if (item.stageIndex < currentStageIndex) {
        // 已过的大阶段 → 已完成
        states[trade] = 'completed';
      } else if (item.stageIndex === currentStageIndex) {
        // 同一大阶段内
        if (item.subIndex <= currentSubIndex) {
          // 当前或之前的位置 → 可用
          states[trade] = (item.subIndex === currentSubIndex) ? 'current' : 'available';
        } else {
          // 同阶段内更后面的位置 → 可提前验收
          states[trade] = 'available';
        }
      } else {
        // 后续大阶段 → 锁定
        states[trade] = 'locked';
      }
    }

    return states;
  },

  /**
   * 根据子阶段ID查找对应的工种名
   * 用于进度页跳转验收时定位到正确的tab
   */
  getTradeBySubId: function(subId) {
    for (var i = 0; i < this.map.length; i++) {
      if (this.map[i].subId === subId) {
        return this.map[i].trade;
      }
    }
    return null;
  },

  /**
   * 根据工种名获取完整映射信息
   */
  getTradeInfo: function(trade) {
    for (var i = 0; i < this.map.length; i++) {
      if (this.map[i].trade === trade) {
        return this.map[i];
      }
    }
    return null;
  },

  /**
   * 获取所有有验收标准的工种列表（用于渲染tab栏）
   * 按 stageIndex + subIndex 排序
   */
  getAvailableTrades: function(decorationType) {
    var result = [];
    for (var i = 0; i < this.map.length; i++) {
      var item = this.map[i];
      // 过滤掉 hidden 和 no_data 的工种
      if (item.secondOnly && decorationType === 'rough') continue;
      if (!item.hasChecklist) continue;
      result.push(item.trade);
    }
    return result;
  },

  /**
   * 获取某个工种的解锁提示文案
   */
  getLockedHint: function(trade) {
    var info = this.getTradeInfo(trade);
    if (!info) return '该工种暂未开放验收';

    var stageNames = ['前期准备', '基础工程', '面子工程', '安装工程', '收尾入住'];
    var stageName = stageNames[info.stageIndex] || '后续阶段';
    return '预计在「' + stageName + '」阶段到达后解锁';
  }
};
