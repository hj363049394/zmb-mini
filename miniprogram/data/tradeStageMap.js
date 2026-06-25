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
      icon: '🔍',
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
      icon: '🔨',
      hasChecklist: true,
      itemCount: 6,
      note: 'second_only, 二手房拆改阶段验收',
      secondOnly: true
    },
    // 水电
    {
      trade: '水电',
      subId: 'sub_sd',
      stageIndex: 1,
      subIndex: 1,
      icon: '💡',
      hasChecklist: true,
      itemCount: 15
    },
    // 封窗 — 通用（毛坯房+二手房都需要），水电后防水前
    {
      trade: '封窗',
      subId: 'sub_fc',
      stageIndex: 1,
      subIndex: 2,
      icon: '🪟',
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
      icon: '🚿',
      hasChecklist: true,
      itemCount: 10
    },
    // 包立管
    {
      trade: '包立管',
      subId: 'sub_blg',
      stageIndex: 1,
      subIndex: 4,
      icon: '🔇',
      hasChecklist: false,
      note: '下水管隔音包管，瓦工贴砖前完成'
    },
    // 瓦工
    {
      trade: '瓦工',
      subId: 'sub_wg',
      stageIndex: 1,
      subIndex: 5,
      icon: '🧱',
      hasChecklist: true,
      itemCount: 12
    },
    // 窗台石门槛石
    {
      trade: '窗台石门槛石',
      subId: 'sub_cts',
      stageIndex: 1,
      subIndex: 6,
      icon: '🪨',
      hasChecklist: false,
      note: '瓦工贴砖时同步安装'
    },
    // 美缝
    {
      trade: '美缝',
      subId: 'sub_mf',
      stageIndex: 1,
      subIndex: 7,
      icon: '✨',
      hasChecklist: false,
      note: '瓦工后木工前，水泥干透后施工'
    },

    // ===== Stage3 面子工程 (stageIndex: 2) =====
    // 木工（含吊顶）
    {
      trade: '木工',
      subId: 'sub_mg',
      stageIndex: 2,
      subIndex: 0,
      icon: '🪚',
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
      icon: '🖌️',
      hasChecklist: true,
      itemCount: 10
    },

    // ===== Stage4 安装工程 (stageIndex: 3) =====
    // 厨卫吊顶
    {
      trade: '厨卫吊顶',
      subId: 'sub_cwd',
      stageIndex: 3,
      subIndex: 0,
      icon: '🔲',
      hasChecklist: false,
      note: '铝扣板/集成吊顶安装'
    },
    // 橱柜安装
    {
      trade: '橱柜安装',
      subId: 'sub_cg',
      stageIndex: 3,
      subIndex: 1,
      icon: '🗄️',
      hasChecklist: true,
      itemCount: 3,
      note: '从原聚合"安装"拆分'
    },
    // 定制家具安装
    {
      trade: '定制家具安装',
      subId: 'sub_dzg',
      stageIndex: 3,
      subIndex: 2,
      icon: '🚪',
      hasChecklist: false,
      note: '衣柜/鞋柜/电视柜等定制柜体'
    },
    // 木门安装
    {
      trade: '木门安装',
      subId: 'sub_men',
      stageIndex: 3,
      subIndex: 3,
      icon: '🚪',
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 地板安装
    {
      trade: '地板安装',
      subId: 'sub_db',
      stageIndex: 3,
      subIndex: 4,
      icon: '🪵',
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 开关插座安装
    {
      trade: '开关插座安装',
      subId: 'sub_kg',
      stageIndex: 3,
      subIndex: 5,
      icon: '🔌',
      hasChecklist: true,
      itemCount: 2,
      note: '从原聚合"安装"拆分'
    },
    // 灯具安装
    {
      trade: '灯具安装',
      subId: 'sub_dj',
      stageIndex: 3,
      subIndex: 6,
      icon: '💡',
      hasChecklist: true,
      itemCount: 1,
      note: '从原聚合"安装"拆分'
    },
    // 卫浴安装
    {
      trade: '卫浴安装',
      subId: 'sub_wy',
      stageIndex: 3,
      subIndex: 7,
      icon: '🚿',
      hasChecklist: true,
      itemCount: 3,
      note: '从原聚合"安装"拆分'
    },
    // 窗帘安装
    {
      trade: '窗帘安装',
      subId: 'sub_cl',
      stageIndex: 3,
      subIndex: 8,
      icon: '🪟',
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
      icon: '🧹',
      hasChecklist: true,
      itemCount: 5,
      note: '开荒保洁验收，确保入住前全屋清洁到位'
    },
    // 通风
    {
      trade: '通风',
      subId: 'sub_tf',
      stageIndex: 4,
      subIndex: 1,
      icon: '🌬️',
      hasChecklist: true,
      itemCount: 4,
      note: '通风阶段验收，确保室内空气质量达标'
    },
    // 软装
    {
      trade: '软装',
      subId: 'sub_rz',
      stageIndex: 4,
      subIndex: 2,
      icon: '🛋️',
      hasChecklist: true,
      itemCount: 4,
      note: '软装布置验收，确保风格统一和品质达标'
    },

    // ===== 局部装修专属工种 =====
    {
      trade: '局部拆除',
      subId: 'sub_p_cc',
      stageIndex: 1,
      subIndex: 0,
      icon: '🔨',
      hasChecklist: true,
      itemCount: 5,
      partialOnly: true,
      note: '局部装修专属，拆除原有瓷砖/洁具等'
    },
    {
      trade: '成品保护',
      subId: 'sub_p_bh',
      stageIndex: 0,
      subIndex: 2,
      icon: '🛡️',
      hasChecklist: true,
      itemCount: 4,
      partialOnly: true,
      note: '局部装修专属，保护未施工区域'
    },

    // ===== 精装房改造专属工种 =====
    {
      trade: '原有设施评估',
      subId: 'sub_l_pg',
      stageIndex: 0,
      subIndex: 0,
      icon: '🔍',
      hasChecklist: true,
      itemCount: 6,
      luxuryOnly: true,
      note: '精装房专属，检查原有设施状况'
    },
    {
      trade: '墙面翻新',
      subId: 'sub_l_qm',
      stageIndex: 1,
      subIndex: 0,
      icon: '🖌️',
      hasChecklist: true,
      itemCount: 5,
      luxuryOnly: true,
      note: '精装房专属，刷漆改色或墙纸更换'
    },
    {
      trade: '灯具更换',
      subId: 'sub_dj',
      stageIndex: 1,
      subIndex: 1,
      icon: '💡',
      hasChecklist: true,
      itemCount: 3,
      luxuryOnly: true,
      note: '精装房专属，更换灯具/开关面板'
    },
    {
      trade: '卫浴更换',
      subId: 'sub_wy',
      stageIndex: 1,
      subIndex: 2,
      icon: '🚿',
      hasChecklist: true,
      itemCount: 4,
      luxuryOnly: true,
      note: '精装房专属，更换花洒/马桶/台盆等'
    },
    {
      trade: '家具选购',
      subId: 'sub_l_jj',
      stageIndex: 2,
      subIndex: 0,
      icon: '🪑',
      hasChecklist: true,
      itemCount: 4,
      luxuryOnly: true,
      note: '精装房专属，家具选购验收'
    }
  ],

  /**
   * 根据子阶段状态映射（新模型），计算每个工种的状态
   *
   * @param {Object} subStageStatus - { subId: 'pending'|'in_progress'|'completed' }
   * @param {string} decorationType  - 装修类型
   * @returns {Object} 以trade为key的状态对象
   */
  getTradeStatesByStatus: function(subStageStatus, decorationType) {
    var self = this;
    var states = {};
    var statusMap = subStageStatus || {};

    for (var i = 0; i < self.map.length; i++) {
      var item = self.map[i];
      var trade = item.trade;

      if (item.secondOnly && decorationType !== 'second') { states[trade] = 'hidden'; continue; }
      if (item.partialOnly && decorationType !== 'partial') { states[trade] = 'hidden'; continue; }
      if (item.luxuryOnly && decorationType !== 'luxury') { states[trade] = 'hidden'; continue; }

      // 局部装修/精装房：隐藏不适用的通用工种
      if (decorationType === 'partial') {
        var partialHidden = ['前期准备', '拆改', '封窗', '木工', '油漆', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '厨卫吊顶', '定制家具安装'];
        if (partialHidden.indexOf(trade) !== -1) { states[trade] = 'hidden'; continue; }
      } else if (decorationType === 'luxury') {
        var luxuryHidden = ['前期准备', '拆改', '水电', '封窗', '防水', '瓦工', '木工', '油漆', '橱柜安装', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '包立管', '窗台石门槛石', '美缝', '厨卫吊顶', '定制家具安装'];
        if (luxuryHidden.indexOf(trade) !== -1) { states[trade] = 'hidden'; continue; }
      }

      var subStatus = statusMap[item.subId] || 'pending';

      // hasChecklist:false 的工种也参与正常状态计算，用户可添加自定义验收项
      if (subStatus === 'completed') {
        states[trade] = 'completed';
      } else if (subStatus === 'in_progress') {
        states[trade] = 'current';
      } else {
        // pending: 检查是否同阶段有已完成的子阶段，有则解锁
        states[trade] = 'locked';
        // 遍历所有映射，找到同阶段且已完成的子阶段
        for (var j = 0; j < self.map.length; j++) {
          var other = self.map[j];
          if (other.stageIndex === item.stageIndex && statusMap[other.subId] === 'completed') {
            states[trade] = 'available';
            break;
          }
          if (other.stageIndex === item.stageIndex && statusMap[other.subId] === 'in_progress') {
            states[trade] = 'available';
            break;
          }
        }
        // 如果同阶段前面有进行中的，也解锁
        if (states[trade] === 'locked') {
          for (var k = 0; k < self.map.length; k++) {
            var prev = self.map[k];
            if (prev.stageIndex < item.stageIndex && statusMap[prev.subId] === 'completed') {
              states[trade] = 'available';
            }
          }
        }
      }
    }

    return states;
  },

  /**
   * 根据当前进度位置，计算每个工种的状态（旧模型兼容）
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

      // second_only 的工种在毛坯房/局部/精装房模式下隐藏
      if (item.secondOnly && decorationType !== 'second') {
        states[trade] = 'hidden';
        continue;
      }

      // partialOnly 的工种仅在局部装修模式下显示
      if (item.partialOnly && decorationType !== 'partial') {
        states[trade] = 'hidden';
        continue;
      }

      // luxuryOnly 的工种仅在精装房模式下显示
      if (item.luxuryOnly && decorationType !== 'luxury') {
        states[trade] = 'hidden';
        continue;
      }

      // 局部装修/精装房：隐藏不适用的通用工种
      if (decorationType === 'partial') {
        // 局部装修不显示的工种
        var partialHidden = ['前期准备', '拆改', '封窗', '木工', '油漆', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '厨卫吊顶', '定制家具安装'];
        if (partialHidden.indexOf(trade) !== -1) {
          states[trade] = 'hidden';
          continue;
        }
      } else if (decorationType === 'luxury') {
        // 精装房不显示的工种
        var luxuryHidden = ['前期准备', '拆改', '水电', '封窗', '防水', '瓦工', '木工', '油漆', '橱柜安装', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '包立管', '窗台石门槛石', '美缝', '厨卫吊顶', '定制家具安装'];
        if (luxuryHidden.indexOf(trade) !== -1) {
          states[trade] = 'hidden';
          continue;
        }
      }

      // 所有工种统一状态计算（hasChecklist:false 的工种也参与，用户可添加自定义验收项）
      if (item.stageIndex < currentStageIndex) {
        states[trade] = 'completed';
      } else if (item.stageIndex === currentStageIndex) {
        if (item.subIndex <= currentSubIndex) {
          states[trade] = (item.subIndex === currentSubIndex) ? 'current' : 'available';
        } else {
          states[trade] = 'available';
        }
      } else {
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
    // 局部装修/精装房模式下不适用的通用工种
    var partialHidden = ['前期准备', '拆改', '封窗', '木工', '油漆', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '厨卫吊顶', '定制家具安装'];
    var luxuryHidden = ['前期准备', '拆改', '水电', '封窗', '防水', '瓦工', '木工', '油漆', '橱柜安装', '木门安装', '地板安装', '开关插座安装', '通风', '软装', '包立管', '窗台石门槛石', '美缝', '厨卫吊顶', '定制家具安装'];

    for (var i = 0; i < this.map.length; i++) {
      var item = this.map[i];
      // 过滤掉 hidden 的工种
      if (item.secondOnly && decorationType !== 'second') continue;
      if (item.partialOnly && decorationType !== 'partial') continue;
      if (item.luxuryOnly && decorationType !== 'luxury') continue;
      if (decorationType === 'partial' && partialHidden.indexOf(item.trade) !== -1) continue;
      if (decorationType === 'luxury' && luxuryHidden.indexOf(item.trade) !== -1) continue;
      // hasChecklist:false 的工种也保留（用户可添加自定义验收项）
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
  },

  /**
   * 获取某个工种的图标
   */
  getTradeIcon: function(trade) {
    var info = this.getTradeInfo(trade);
    return info ? info.icon : '🔧';
  }
};
