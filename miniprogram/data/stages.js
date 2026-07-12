// 阶段配置 — stage_id 全局唯一化（v4）
// 所有 stage id 加 type 前缀：rough_stage_1 / partial_stage_1 / luxury_stage_1 / second_stage_1
// v3: 精装房3阶段重命名 + stage_id 全局唯一化
// v4: 二手房翻新独立6阶段配置，新增"拆旧工程"阶段（含拆旧验收完整内容）
// STAGES_VERSION 用于触发本地数据迁移

var STAGES_VERSION = 'v4';

// 历史阶段名 → v3/v4 stage_id 映射表（覆盖 v1/v2/v3 所有旧名）
// rough 用 rough_ 前缀；second 用 second_ 前缀；partial/luxury 在 resolveStageIdByName 中做前缀替换
var LEGACY_STAGE_NAME_TO_ID = {
  // v1 旧名（rough/second）
  '前期准备': 'rough_stage_1',
  '基础工程': 'rough_stage_2',
  '面子工程': 'rough_stage_3',
  '安装工程': 'rough_stage_4',
  '收尾入住': 'rough_stage_5',
  // v2 新名（rough/second，与 v3 一致）
  '开工准备': 'rough_stage_1',
  '水电瓦工': 'rough_stage_2',
  '木工油漆': 'rough_stage_3',
  '主材安装': 'rough_stage_4',
  '软装入住': 'rough_stage_5',
  // 局部装修 v2 名（v3 一致）
  '局部施工': 'partial_stage_2',
  '安装收尾': 'partial_stage_3',
  // 精装房改造 v2 旧名
  '局部改造': 'luxury_stage_2',
  '软装搭配': 'luxury_stage_3',
  // v4 二手房翻新：v3 旧名（二手房复用 rough 阶段，v4 独立为 second_ 前缀）
  // 注意：二手房历史数据 stage 字段存的是 rough 阶段名，迁移时按 stage_id 重组，
  // 这里不直接映射名 → second_，避免影响 rough 类型的 resolveStageIdByName
};

module.exports = {
  // 版本标记（用于触发数据迁移）
  STAGES_VERSION: STAGES_VERSION,
  // 历史名映射表（业务模块通过 resolveStageIdByName 间接使用）
  LEGACY_STAGE_NAME_TO_ID: LEGACY_STAGE_NAME_TO_ID,

  // 装修类型配置
  types: [
    { id: 'rough', name: '毛坯房装修', icon: '🏠', desc: '新房毛坯，从零开始装修', mvp: true },
    { id: 'second', name: '二手房翻新', icon: '🔄', desc: '老房改造，需拆除原有装修，含拆旧和换窗', mvp: true },
    { id: 'partial', name: '局部装修', icon: '🔧', desc: '只翻新厨房/卫生间等局部空间', mvp: true },
    { id: 'luxury', name: '精装房改造', icon: '✨', desc: '已精装，只需局部改造和软装', mvp: true }
  ],

  // 5大阶段定义（毛坯房/二手房通用，stage_id 加 rough_ 前缀）
  stages: [
    {
      id: 'rough_stage_1', name: '开工准备', icon: '📋', desc: '动工前的验房、设计与报批', order: 1, estimatedDays: 14,
      sub_stages: [
        { id: 'sub_yf', name: '精细验房', icon: '🔍', optional: false },
        { id: 'sub_sj', name: '设计方案确认', icon: '📐', optional: false },
        { id: 'sub_wyb', name: '物业报备', icon: '📝', optional: false }
      ]
    },
    {
      id: 'rough_stage_2', name: '水电瓦工', icon: '🏗️', desc: '水电路改造与泥瓦贴砖', order: 2, estimatedDays: 45,
      sub_stages: [
        { id: 'sub_cj', name: '拆改', icon: '🔨', optional: true, second_required: true, desc: '含砸墙拆除与砌墙新建，二手房必选，毛坯房按需' },
        { id: 'sub_sd', name: '水电', icon: '💡', optional: false },
        { id: 'sub_fc', name: '封窗', icon: '🪟', optional: false, desc: '阳台封闭/换窗，水电后防水前完成' },
        { id: 'sub_fs', name: '防水', icon: '🚿', optional: false },
        { id: 'sub_blg', name: '包立管', icon: '🔇', optional: false, desc: '下水管隔音包管，瓦工贴砖前完成' },
        { id: 'sub_wg', name: '瓦工', icon: '🧱', optional: false },
        { id: 'sub_cts', name: '窗台石门槛石', icon: '🪨', optional: false, desc: '瓦工贴砖时同步安装' },
        { id: 'sub_mf', name: '美缝', icon: '✨', optional: false, desc: '瓦工后木工前，水泥干透后施工' }
      ]
    },
    {
      id: 'rough_stage_3', name: '木工油漆', icon: '🎨', desc: '吊顶造型与墙面涂装', order: 3, estimatedDays: 25,
      sub_stages: [
        { id: 'sub_mg', name: '木工', icon: '🪚', optional: true, desc: '含吊顶龙骨/石膏板/窗帘盒，无吊顶无定制柜可跳过' },
        { id: 'sub_yq', name: '油漆', icon: '🖌️', optional: false }
      ]
    },
    {
      id: 'rough_stage_4', name: '主材安装', icon: '🔧', desc: '橱柜门窗地板等成品进场', order: 4, estimatedDays: 30,
      sub_stages: [
        { id: 'sub_cwd', name: '厨卫吊顶', icon: '🔲', optional: false, desc: '铝扣板/集成吊顶安装' },
        { id: 'sub_cg', name: '橱柜安装', icon: '🗄️', optional: false },
        { id: 'sub_dzg', name: '定制家具安装', icon: '🚪', optional: true, desc: '衣柜/鞋柜/电视柜等定制柜体' },
        { id: 'sub_men', name: '木门安装', icon: '🚪', optional: false },
        { id: 'sub_db', name: '地板安装', icon: '🪵', optional: false },
        { id: 'sub_kg', name: '开关插座安装', icon: '🔌', optional: false },
        { id: 'sub_dj', name: '灯具安装', icon: '💡', optional: false },
        { id: 'sub_wy', name: '卫浴安装', icon: '🚿', optional: false },
        { id: 'sub_cl', name: '窗帘安装', icon: '🪟', optional: false }
      ]
    },
    {
      id: 'rough_stage_5', name: '软装入住', icon: '🏠', desc: '保洁通风后布置软装', order: 5, estimatedDays: 60,
      sub_stages: [
        { id: 'sub_bj', name: '保洁', icon: '🧹', optional: false },
        { id: 'sub_tf', name: '通风', icon: '🌬️', optional: false },
        { id: 'sub_rz', name: '软装', icon: '🛋️', optional: false }
      ]
    }
  ],

  // 局部装修阶段定义（stage_id 加 partial_ 前缀）
  partialStages: [
    {
      id: 'partial_stage_1', name: '开工准备', icon: '📋', desc: '空间选定与方案确认', order: 1, estimatedDays: 7,
      sub_stages: [
        { id: 'sub_p_kj', name: '空间选择', icon: '🏠', optional: false, desc: '选择需要装修的空间（厨房/卫生间/阳台等）' },
        { id: 'sub_p_fa', name: '方案确认', icon: '📐', optional: false },
        { id: 'sub_p_bh', name: '成品保护', icon: '🛡️', optional: false, desc: '保护未施工区域的成品和地面' },
        { id: 'sub_wyb', name: '物业报备', icon: '📝', optional: false }
      ]
    },
    {
      id: 'partial_stage_2', name: '局部施工', icon: '🏗️', desc: '水电防水与瓦工贴砖', order: 2, estimatedDays: 20,
      sub_stages: [
        { id: 'sub_p_cc', name: '局部拆除', icon: '🔨', optional: true, desc: '如需拆除原有瓷砖/洁具等' },
        { id: 'sub_sd', name: '水电', icon: '💡', optional: false, desc: '局部水电改造，点位调整' },
        { id: 'sub_fs', name: '防水', icon: '🚿', optional: false, desc: '卫生间/厨房防水必做' },
        { id: 'sub_blg', name: '包立管', icon: '🔇', optional: false, desc: '下水管隔音包管' },
        { id: 'sub_wg', name: '瓦工', icon: '🧱', optional: false, desc: '局部贴砖' },
        { id: 'sub_cts', name: '窗台石门槛石', icon: '🪨', optional: true, desc: '如需更换窗台石/门槛石' },
        { id: 'sub_mf', name: '美缝', icon: '✨', optional: false, desc: '贴砖后水泥干透施工' }
      ]
    },
    {
      id: 'partial_stage_3', name: '安装收尾', icon: '🔧', desc: '洁具橱柜安装与保洁', order: 3, estimatedDays: 10,
      sub_stages: [
        { id: 'sub_cwd', name: '厨卫吊顶', icon: '🔲', optional: true, desc: '厨房/卫生间吊顶更换' },
        { id: 'sub_cg', name: '橱柜安装', icon: '🗄️', optional: true, desc: '厨房翻新时必选' },
        { id: 'sub_dzg', name: '定制家具安装', icon: '🚪', optional: true, desc: '定制柜体安装' },
        { id: 'sub_wy', name: '卫浴安装', icon: '🚿', optional: true, desc: '卫生间翻新时必选' },
        { id: 'sub_dj', name: '灯具安装', icon: '💡', optional: true },
        { id: 'sub_cl', name: '窗帘安装', icon: '🪟', optional: true },
        { id: 'sub_bj', name: '保洁', icon: '🧹', optional: false }
      ]
    }
  ],

  // 精装房改造阶段定义（stage_id 加 luxury_ 前缀）
  // v3 重命名：前期准备→开工准备 / 局部改造→木工油漆 / 软装搭配→软装入住
  luxuryStages: [
    {
      id: 'luxury_stage_1', name: '开工准备', icon: '📋', desc: '原有设施评估与方案确认', order: 1, estimatedDays: 7,
      sub_stages: [
        { id: 'sub_l_pg', name: '原有设施评估', icon: '🔍', optional: false, desc: '检查精装房原有设施状况' },
        { id: 'sub_sj', name: '改造方案确认', icon: '📐', optional: false, desc: '确认改造范围和软装方案' }
      ]
    },
    {
      id: 'luxury_stage_2', name: '木工油漆', icon: '🔧', desc: '墙面灯具卫浴局部翻新', order: 2, estimatedDays: 15,
      sub_stages: [
        { id: 'sub_l_qm', name: '墙面翻新', icon: '🖌️', optional: true, desc: '如需刷漆改色或墙纸更换' },
        { id: 'sub_dj', name: '灯具更换', icon: '💡', optional: true, desc: '更换灯具/开关面板' },
        { id: 'sub_wy', name: '卫浴更换', icon: '🚿', optional: true, desc: '更换花洒/马桶/台盆等' }
      ]
    },
    {
      id: 'luxury_stage_3', name: '软装入住', icon: '🛋️', desc: '家具窗帘与软装布置', order: 3, estimatedDays: 20,
      sub_stages: [
        { id: 'sub_l_jj', name: '家具选购', icon: '🪑', optional: false },
        { id: 'sub_cl', name: '窗帘安装', icon: '🪟', optional: false },
        { id: 'sub_rz', name: '软装布置', icon: '🎨', optional: false, desc: '挂画/绿植/摆件/地毯等' },
        { id: 'sub_bj', name: '保洁', icon: '🧹', optional: false }
      ]
    }
  ],

  // 二手房翻新阶段定义（v4 独立配置，stage_id 加 second_ 前缀）
  // 与 rough 的差异：① 新增"拆旧工程"阶段（含拆旧验收）；② 水电瓦工阶段移除"拆改"子阶段
  secondStages: [
    {
      id: 'second_stage_1', name: '开工准备', icon: '📋', desc: '动工前的验房、设计与报批', order: 1, estimatedDays: 14,
      sub_stages: [
        { id: 'sub_yf', name: '精细验房', icon: '🔍', optional: false },
        { id: 'sub_sj', name: '设计方案确认', icon: '📐', optional: false },
        { id: 'sub_wyb', name: '物业报备', icon: '📝', optional: false }
      ]
    },
    {
      id: 'second_stage_2', name: '拆旧工程', icon: '🔨', desc: '原装修拆除与拆旧验收', order: 2, estimatedDays: 10,
      sub_stages: [
        { id: 'sub_s_cj', name: '拆改', icon: '⚒️', optional: false, desc: '砸墙拆除与砌墙新建，按设计图纸执行' },
        { id: 'sub_s_cc', name: '拆除清运', icon: '🚚', optional: false, desc: '旧瓷砖/地板/门窗/洁具/橱柜/吊顶拆除及垃圾外运' },
        { id: 'sub_s_yb', name: '隐蔽检查', icon: '🔬', optional: false, desc: '原管线走向/原防水层/墙体结构检查，确认是否需重做' },
        { id: 'sub_s_ys', name: '拆旧验收', icon: '✅', optional: false, desc: '业主+工长+设计师三方验收：拆除范围、隐蔽状况、增项清单、成品保护' }
      ]
    },
    {
      id: 'second_stage_3', name: '水电瓦工', icon: '🏗️', desc: '水电路改造与泥瓦贴砖', order: 3, estimatedDays: 45,
      sub_stages: [
        { id: 'sub_sd', name: '水电', icon: '💡', optional: false },
        { id: 'sub_fc', name: '封窗', icon: '🪟', optional: false, desc: '阳台封闭/换窗，水电后防水前完成' },
        { id: 'sub_fs', name: '防水', icon: '🚿', optional: false },
        { id: 'sub_blg', name: '包立管', icon: '🔇', optional: false, desc: '下水管隔音包管，瓦工贴砖前完成' },
        { id: 'sub_wg', name: '瓦工', icon: '🧱', optional: false },
        { id: 'sub_cts', name: '窗台石门槛石', icon: '🪨', optional: false, desc: '瓦工贴砖时同步安装' },
        { id: 'sub_mf', name: '美缝', icon: '✨', optional: false, desc: '瓦工后木工前，水泥干透后施工' }
      ]
    },
    {
      id: 'second_stage_4', name: '木工油漆', icon: '🎨', desc: '吊顶造型与墙面涂装', order: 4, estimatedDays: 25,
      sub_stages: [
        { id: 'sub_mg', name: '木工', icon: '🪚', optional: true, desc: '含吊顶龙骨/石膏板/窗帘盒，无吊顶无定制柜可跳过' },
        { id: 'sub_yq', name: '油漆', icon: '🖌️', optional: false }
      ]
    },
    {
      id: 'second_stage_5', name: '主材安装', icon: '🔧', desc: '橱柜门窗地板等成品进场', order: 5, estimatedDays: 30,
      sub_stages: [
        { id: 'sub_cwd', name: '厨卫吊顶', icon: '🔲', optional: false, desc: '铝扣板/集成吊顶安装' },
        { id: 'sub_cg', name: '橱柜安装', icon: '🗄️', optional: false },
        { id: 'sub_dzg', name: '定制家具安装', icon: '🚪', optional: true, desc: '衣柜/鞋柜/电视柜等定制柜体' },
        { id: 'sub_men', name: '木门安装', icon: '🚪', optional: false },
        { id: 'sub_db', name: '地板安装', icon: '🪵', optional: false },
        { id: 'sub_kg', name: '开关插座安装', icon: '🔌', optional: false },
        { id: 'sub_dj', name: '灯具安装', icon: '💡', optional: false },
        { id: 'sub_wy', name: '卫浴安装', icon: '🚿', optional: false },
        { id: 'sub_cl', name: '窗帘安装', icon: '🪟', optional: false }
      ]
    },
    {
      id: 'second_stage_6', name: '软装入住', icon: '🏠', desc: '保洁通风后布置软装', order: 6, estimatedDays: 60,
      sub_stages: [
        { id: 'sub_bj', name: '保洁', icon: '🧹', optional: false },
        { id: 'sub_tf', name: '通风', icon: '🌬️', optional: false },
        { id: 'sub_rz', name: '软装', icon: '🛋️', optional: false }
      ]
    }
  ],

  // 获取指定装修类型的阶段配置
  // includeCustom: 是否包含用户自定义子阶段（仅进度页传 true，记账/吐槽等不传）
  getStages: function(type, includeCustom) {
    var result;
    if (type === 'rough') {
      result = this.stages.map(function(stage) {
        return Object.assign({}, stage, {
          sub_stages: stage.sub_stages.filter(function(sub) {
            return !sub.second_only;
          })
        });
      });
    } else if (type === 'second') {
      // v4: 二手房独立6阶段配置（含拆旧工程阶段）
      result = this.secondStages;
    } else if (type === 'partial') {
      result = this.partialStages;
    } else if (type === 'luxury') {
      result = this.luxuryStages;
    } else {
      result = this.stages;
    }

    if (includeCustom) {
      var customSubs = this.getCustomSubStages(type);
      if (customSubs.length > 0) {
        result = result.map(function(stage) {
          var stageCustomSubs = customSubs.filter(function(cs) {
            return cs.parentId === stage.id;
          });
          if (stageCustomSubs.length === 0) return stage;
          var newSubs = stage.sub_stages.concat(stageCustomSubs.map(function(cs) {
            return {
              id: cs.id,
              name: cs.name,
              icon: cs.icon,
              optional: cs.optional,
              custom: true
            };
          }));
          return Object.assign({}, stage, { sub_stages: newSubs });
        });
      }
    }

    return result;
  },

  // normalize 旧格式 stage_id（如 stage_1 → rough_stage_1）
  // 已带前缀的直接返回；second v4 用 second_ 前缀（v3 旧 second 数据用 rough_ 前缀，迁移后改 second_）
  normalizeStageId: function(stageId, decorationType) {
    if (!stageId) return '';
    if (stageId.indexOf('rough_') === 0 || stageId.indexOf('partial_') === 0 ||
        stageId.indexOf('luxury_') === 0 || stageId.indexOf('second_') === 0) {
      return stageId;
    }
    var type = decorationType || (wx.getStorageSync('decoration_type') || 'rough');
    var prefix = (type === 'partial') ? 'partial'
               : (type === 'luxury') ? 'luxury'
               : (type === 'second') ? 'second'
               : 'rough';
    return prefix + '_' + stageId;
  },

  // 根据 stage 名反查 stage_id（含历史名映射，partial/luxury/second 做前缀替换）
  resolveStageIdByName: function(stageName, decorationType) {
    if (!stageName) return '';
    var type = decorationType || (wx.getStorageSync('decoration_type') || 'rough');
    // 先在当前类型的 stages 里按名查找
    var stages = this.getStages(type);
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].name === stageName) return stages[i].id;
    }
    // 再走历史名映射表
    var legacyId = LEGACY_STAGE_NAME_TO_ID[stageName];
    if (legacyId) {
      // rough_ 前缀替换为 partial_ / luxury_ / second_
      if (type === 'partial' && legacyId.indexOf('rough_') === 0) {
        return legacyId.replace('rough_', 'partial_');
      }
      if (type === 'luxury' && legacyId.indexOf('rough_') === 0) {
        return legacyId.replace('rough_', 'luxury_');
      }
      // second 类型：v4 阶段已独立，rough_ 旧名映射需特殊处理
      // 二手房历史数据走 stageMigration 重组（rough_stage_N → second_stage_N'），不在此处简单替换
      // 当前类型已查过 stages，未命中说明是已废弃的旧名，返回原 legacyId（rough_ 前缀）
      return legacyId;
    }
    return '';
  },

  // 通过 stage_id 或 sub_stage_id 反查当前名称（用于改名后显示一致）
  resolveNameById: function(id) {
    if (!id) return '';
    var types = ['rough', 'second', 'partial', 'luxury'];
    for (var t = 0; t < types.length; t++) {
      var stages = this.getStages(types[t]);
      for (var i = 0; i < stages.length; i++) {
        if (stages[i].id === id) return stages[i].name;
        for (var j = 0; j < stages[i].sub_stages.length; j++) {
          if (stages[i].sub_stages[j].id === id) return stages[i].sub_stages[j].name;
        }
      }
    }
    return '';
  },

  // 规范化记录的显示名：把历史阶段名/子阶段名映射到当前名（用于历史数据显示一致）
  // 优先用 stage_id/sub_stage_id 反查；缺失时用 stage/category 名通过 resolveStageIdByName 反查
  // 直接修改 record.stage / record.category 为当前名（不影响过滤/编辑逻辑，因为 resolveStageIdByName 同时支持新名与历史名）
  normalizeRecordDisplay: function(record, decorationType) {
    if (!record) return record;
    var type = decorationType || (wx.getStorageSync('decoration_type') || 'rough');
    // 阶段显示名
    var stageId = record.stage_id || '';
    if (stageId) {
      stageId = this.normalizeStageId(stageId, type);
    } else if (record.stage && record.stage !== '其他') {
      stageId = this.resolveStageIdByName(record.stage, type);
    }
    if (stageId) {
      var currentName = this.resolveNameById(stageId);
      if (currentName) record.stage = currentName;
    }
    // 子阶段显示名
    var subId = record.sub_stage_id || '';
    if (!subId && record.category && record.category !== '其他') {
      // 通过 category 名在所属 stage 的 sub_stages 中反查 sub_stage_id
      if (stageId) {
        var stages = this.getStages(type);
        for (var i = 0; i < stages.length; i++) {
          if (stages[i].id === stageId) {
            for (var j = 0; j < stages[i].sub_stages.length; j++) {
              if (stages[i].sub_stages[j].name === record.category) {
                subId = stages[i].sub_stages[j].id;
                break;
              }
            }
            break;
          }
        }
      }
    }
    if (subId) {
      var currentSubName = this.resolveNameById(subId);
      if (currentSubName) record.category = currentSubName;
    }
    return record;
  },

  // ===== 自定义子阶段管理 =====

  getCustomSubStages: function(type) {
    var key = (type || wx.getStorageSync('decoration_type') || 'rough') + '_custom_subs';
    return wx.getStorageSync(key) || [];
  },

  addCustomSubStage: function(type, parentId, name, icon, optional) {
    var customSubs = this.getCustomSubStages(type);
    var newSub = {
      id: 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      parentId: parentId,
      name: name,
      icon: icon || '🔧',
      optional: optional !== false,
      custom: true,
      content: {
        what_to_do: [],
        how_to_check: [],
        next_prepare: [],
        trade: name || ''
      },
      createTime: Date.now()
    };
    customSubs.push(newSub);
    var key = (type || wx.getStorageSync('decoration_type') || 'rough') + '_custom_subs';
    wx.setStorageSync(key, customSubs);
    return newSub;
  },

  updateCustomSubStage: function(type, id, updates) {
    var customSubs = this.getCustomSubStages(type);
    for (var i = 0; i < customSubs.length; i++) {
      if (customSubs[i].id === id) {
        if (updates.name !== undefined) customSubs[i].name = updates.name;
        if (updates.icon !== undefined) customSubs[i].icon = updates.icon;
        if (updates.optional !== undefined) customSubs[i].optional = updates.optional;
        if (updates.parentId !== undefined) customSubs[i].parentId = updates.parentId;
        if (updates.content !== undefined) customSubs[i].content = updates.content;
        break;
      }
    }
    var key = (type || wx.getStorageSync('decoration_type') || 'rough') + '_custom_subs';
    wx.setStorageSync(key, customSubs);
  },

  deleteCustomSubStage: function(type, id) {
    var customSubs = this.getCustomSubStages(type);
    customSubs = customSubs.filter(function(cs) { return cs.id !== id; });
    var key = (type || wx.getStorageSync('decoration_type') || 'rough') + '_custom_subs';
    wx.setStorageSync(key, customSubs);

    var prefix = (type || wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    if (subStageStatus[id]) {
      delete subStageStatus[id];
      wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    }
    // V1.14：同步删除时间戳
    var subStageUpdatedAt = wx.getStorageSync(prefix + 'subStageUpdatedAt') || {};
    if (subStageUpdatedAt[id]) {
      delete subStageUpdatedAt[id];
      wx.setStorageSync(prefix + 'subStageUpdatedAt', subStageUpdatedAt);
    }
  },

  getCustomSubStage: function(type, id) {
    var customSubs = this.getCustomSubStages(type);
    for (var i = 0; i < customSubs.length; i++) {
      if (customSubs[i].id === id) return customSubs[i];
    }
    return null;
  }
};
