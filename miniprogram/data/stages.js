module.exports = {
  // 装修类型配置
  types: [
    {
      id: 'rough',
      name: '毛坯房装修',
      icon: '🏠',
      desc: '新房毛坯，从零开始装修',
      mvp: true
    },
    {
      id: 'second',
      name: '二手房翻新',
      icon: '🔄',
      desc: '老房改造，需拆除原有装修，含拆旧和换窗',
      mvp: true
    },
    {
      id: 'partial',
      name: '局部装修',
      icon: '🔧',
      desc: '只翻新厨房/卫生间等局部空间',
      mvp: false
    },
    {
      id: 'luxury',
      name: '精装房改造',
      icon: '✨',
      desc: '已精装，只需局部改造和软装',
      mvp: false
    }
  ],

  // 5大阶段定义
  stages: [
    {
      id: 'stage_1',
      name: '前期准备',
      icon: '📋',
      order: 1,
      sub_stages: [
        { id: 'sub_yf', name: '精细验房', icon: '🔍', optional: false },
        { id: 'sub_sj', name: '设计方案确认', icon: '📐', optional: false },
        { id: 'sub_wy', name: '物业报备', icon: '📝', optional: false }
      ]
    },
    {
      id: 'stage_2',
      name: '基础工程',
      icon: '🏗️',
      order: 2,
      sub_stages: [
        { id: 'sub_cj', name: '拆改', icon: '🔨', optional: true, second_only: true, second_required: true, desc: '二手房必选，毛坯房可跳过' },
        { id: 'sub_sd', name: '水电', icon: '💡', optional: false },
        { id: 'sub_fc', name: '封窗', icon: '🪟', optional: false, desc: '阳台封闭/换窗，水电后防水前完成' },
        { id: 'sub_fs', name: '防水', icon: '🚿', optional: false },
        { id: 'sub_wg', name: '瓦工', icon: '🧱', optional: false }
      ]
    },
    {
      id: 'stage_3',
      name: '面子工程',
      icon: '🎨',
      order: 3,
      sub_stages: [
        { id: 'sub_mg', name: '木工', icon: '🪚', optional: true, desc: '含吊顶龙骨/石膏板/窗帘盒，无吊顶无定制柜可跳过' },
        { id: 'sub_yq', name: '油漆', icon: '🖌️', optional: false }
      ]
    },
    {
      id: 'stage_4',
      name: '安装工程',
      icon: '🔧',
      order: 4,
      sub_stages: [
        { id: 'sub_cg', name: '橱柜安装', icon: '🗄️', optional: false },
        { id: 'sub_men', name: '木门安装', icon: '🚪', optional: false },
        { id: 'sub_db', name: '地板安装', icon: '🪵', optional: false },
        { id: 'sub_kg', name: '开关插座安装', icon: '🔌', optional: false },
        { id: 'sub_dj', name: '灯具安装', icon: '💡', optional: false },
        { id: 'sub_wy', name: '卫浴安装', icon: '🚿', optional: false },
        { id: 'sub_cl', name: '窗帘安装', icon: '🪟', optional: false }
      ]
    },
    {
      id: 'stage_5',
      name: '收尾入住',
      icon: '🏠',
      order: 5,
      sub_stages: [
        { id: 'sub_bj', name: '保洁', icon: '🧹', optional: false },
        { id: 'sub_tf', name: '通风', icon: '🌬️', optional: false },
        { id: 'sub_rz', name: '软装', icon: '🛋️', optional: false }
      ]
    }
  ],

  // 获取指定装修类型的阶段配置
  getStages: function(type) {
    var allStages = this.stages;
    if (type === 'rough') {
      // 毛坯房：移除second_only的子阶段
      return allStages.map(function(stage) {
        return Object.assign({}, stage, {
          sub_stages: stage.sub_stages.filter(function(sub) {
            return !sub.second_only;
          })
        });
      });
    } else if (type === 'second') {
      // 二手房：全部子阶段保留，second_only的变为必选或可选
      return allStages.map(function(stage) {
        return Object.assign({}, stage, {
          sub_stages: stage.sub_stages.map(function(sub) {
            if (sub.second_only && sub.second_required) {
              return Object.assign({}, sub, { optional: false });
            }
            return sub;
          })
        });
      });
    }
    return allStages;
  }
};
