var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');

// 施工阶段子阶段详情数据
var subStageDetails = {
  // ===== 毛坯房/二手房通用 =====
  'sub_sd': {
    what_to_do: ['确认电路走向和开关位置', '水路改造打压测试', '强弱电分管铺设', '水电点位确认'],
    how_to_check: ['冷热水管间距≥15cm', '打压0.8MPa持压30分钟', '强弱电间距≥30cm'],
    next_prepare: ['预约防水施工', '确认瓷砖款式和数量', '准备地漏和门槛石'],
    trade: '水电'
  },
  'sub_fs': {
    what_to_do: ['卫生间地面清理', '涂刷防水涂料2-3遍', '门口做挡水条', '闭水试验48小时'],
    how_to_check: ['闭水试验48h无渗漏', '淋浴区防水≥1.8m', '卫生间墙面上翻≥30cm'],
    next_prepare: ['确认瓷砖到货', '预约瓦工进场', '准备地漏和角阀'],
    trade: '防水'
  },
  'sub_wg': {
    what_to_do: ['铺贴墙砖', '铺贴地砖', '安装地漏', '做地面找平'],
    how_to_check: ['墙砖空鼓率≤5%', '地砖空鼓率≤3%', '地漏排水顺畅'],
    next_prepare: ['预约木工测量', '确认吊顶方案', '准备板材'],
    trade: '瓦工'
  },
  'sub_mg': {
    what_to_do: ['吊顶龙骨安装', '石膏板封面', '柜体制作安装', '窗帘盒制作'],
    how_to_check: ['石膏板V型缝处理', '吊顶转角7字板', '吊顶牢固无松动'],
    next_prepare: ['预约油漆工', '确认乳胶漆色号', '准备网格布和角条'],
    trade: '木工'
  },
  'sub_yq': {
    what_to_do: ['墙面挂网格布', '刮腻子2-3遍', '打磨平整', '底漆1遍+面漆2遍'],
    how_to_check: ['墙面网格布满铺', '阴阳角条顺直', '墙面无开裂无起皮'],
    next_prepare: ['预约橱柜复测', '确认木门尺寸', '准备五金件'],
    trade: '油漆'
  },

  // ===== 局部装修专属 =====
  'sub_p_kj': {
    what_to_do: ['确定需要翻新的空间', '测量空间尺寸', '确认改造范围', '列出保留和更换清单'],
    how_to_check: ['改造范围已明确', '尺寸数据已记录', '保留项目已标注'],
    next_prepare: ['联系施工方报价', '确认材料清单', '预约成品保护'],
    trade: '前期准备'
  },
  'sub_p_fa': {
    what_to_do: ['确认局部改造方案', '选定材料和颜色', '确认水电点位调整', '确认工期和预算'],
    how_to_check: ['方案已确认签字', '材料已选定', '预算已确认'],
    next_prepare: ['购买材料', '预约施工', '准备成品保护材料'],
    trade: '前期准备'
  },
  'sub_p_bh': {
    what_to_do: ['保护未施工区域地面', '保护门窗和家具', '保护管线和开关', '保护下水口'],
    how_to_check: ['地面保护膜已铺设', '门窗已贴保护膜', '下水口已封堵'],
    next_prepare: ['开始拆除施工', '确认拆除范围', '准备垃圾清运'],
    trade: '成品保护'
  },
  'sub_p_cc': {
    what_to_do: ['拆除原有瓷砖', '拆除旧洁具/橱柜', '拆除旧水电管线', '清理垃圾'],
    how_to_check: ['拆除范围正确无多拆', '承重墙未破坏', '垃圾已清运'],
    next_prepare: ['预约水电改造', '确认新水电方案', '准备新材料'],
    trade: '局部拆除'
  },

  // ===== 精装房改造专属 =====
  'sub_l_pg': {
    what_to_do: ['检查墙面空鼓', '检查门窗密封性', '检查水电设施', '检查防水状况', '记录需改造项目'],
    how_to_check: ['墙面空鼓率≤5%', '门窗开关顺畅', '水电正常使用', '防水无渗漏'],
    next_prepare: ['制定改造方案', '确认改造预算', '选择软装风格'],
    trade: '原有设施评估'
  },
  'sub_l_qm': {
    what_to_do: ['墙面打磨处理', '涂刷底漆', '涂刷面漆或贴墙纸', '阴阳角处理'],
    how_to_check: ['墙面平整无流挂', '颜色均匀无色差', '墙纸无气泡无翘边'],
    next_prepare: ['安装灯具', '安装窗帘', '选购家具'],
    trade: '墙面翻新'
  },
  'sub_l_jj': {
    what_to_do: ['测量空间尺寸', '确认家具风格和材质', '下单定制或购买成品', '验收入场安装'],
    how_to_check: ['尺寸与空间匹配', '材质与样品一致', '安装牢固无损坏'],
    next_prepare: ['窗帘测量安装', '软装布置', '保洁入住'],
    trade: '家具选购'
  }
};

Page({
  data: {
    stageId: '',
    subId: '',
    subStage: null,
    stageName: '',
    details: null,
    status: 'locked',
    dayCount: 0,
    collapsed: { what: false, check: false, next: true },
    // 前期准备阶段专用
    isPrep: false,
    prepSubStages: [],
    prepNextPreparations: [],
    prepCollapsed: {}
  },

  onLoad: function(options) {
    var stageId = options.stageId || '';
    var subId = options.subId || '';
    var isPrep = options.isPrep === '1';
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type);

    var subStage = null;
    var stageName = '';
    stages.forEach(function(stage) {
      stage.sub_stages.forEach(function(sub) {
        if (sub.id === subId) {
          subStage = sub;
          stageName = stage.name;
        }
      });
    });

    // 前期准备阶段
    if (isPrep || stageId === 'stage_1') {
      var prepSubStages = prepData.getSubStagesWithStatus();
      var prepCollapsed = {};
      prepSubStages.forEach(function(sub) {
        prepCollapsed[sub.id] = false; // 默认展开
      });
      this.setData({
        stageId: stageId,
        subId: subId,
        subStage: subStage || { id: 'sub_yf', name: '前期准备', icon: '📋' },
        stageName: '前期准备',
        isPrep: true,
        prepSubStages: prepSubStages,
        prepNextPreparations: prepData.nextPreparations,
        prepCollapsed: prepCollapsed,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 施工阶段
    var details = subStageDetails[subId] || { what_to_do: [], how_to_check: [], next_prepare: [], trade: '' };

    var currentSubId = wx.getStorageSync('currentSubId') || '';
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var completedSubs = wx.getStorageSync(typePrefix + '_completedSubs') || [];
    var status = 'locked';
    if (completedSubs.indexOf(subId) !== -1) {
      status = 'done';
    } else if (subId === currentSubId) {
      status = 'current';
    }

    var dayCount = 0;
    if (status === 'current') {
      dayCount = this._calcDayCount();
    }

    this.setData({
      stageId: stageId,
      subId: subId,
      subStage: subStage,
      stageName: stageName,
      details: details,
      status: status,
      dayCount: dayCount
    });
  },

  _calcDayCount: function() {
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      return Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
    }
    return 1;
  },

  toggleCollapse: function(e) {
    var key = e.currentTarget.dataset.key;
    var collapsed = this.data.collapsed;
    collapsed[key] = !collapsed[key];
    this.setData({ collapsed: collapsed });
  },

  // 前期准备阶段：折叠面板
  togglePrepCollapse: function(e) {
    var subId = e.currentTarget.dataset.subId;
    var prepCollapsed = this.data.prepCollapsed;
    prepCollapsed[subId] = !prepCollapsed[subId];
    this.setData({ prepCollapsed: prepCollapsed });
  },

  // 前期准备阶段：切换准备事项完成状态
  togglePrepItem: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    prepData.toggleItem(itemId);
    var prepSubStages = prepData.getSubStagesWithStatus();
    this.setData({ prepSubStages: prepSubStages });
  },

  // 前期准备阶段：标记完成
  completePrep: function() {
    var that = this;
    wx.showModal({
      title: '确认完成',
      content: '确认前期准备已完成？完成后将进入基础工程阶段',
      confirmColor: '#00B894',
      success: function(res) {
        if (res.confirm) {
          wx.setStorageSync('currentStageIndex', 1);
          wx.setStorageSync('currentSubIndex', 0);
          getApp().pushAllToCloud();
          // 同步到云端
          var app = getApp();
          app.syncProgressToCloud();
          wx.reLaunch({
            url: '/pages/progress/index'
          });
        }
      }
    });
  },

  goToReference: function() {
    var trade = this.data.details.trade || '';
    var tradesA = ['水电', '防水', '瓦工'];
    var pkg = tradesA.indexOf(trade) >= 0 ? 'packageRefA' : 'packageRefB';
    wx.navigateTo({ url: '/' + pkg + '/pages/reference/index?trade=' + trade });
  },

  goToInspiration: function() {
    wx.navigateTo({ url: '/pages/inspiration/index?subId=' + this.data.subId });
  },

  goToWorker: function() {
    wx.navigateTo({ url: '/pages/worker/index' });
  },

  goToChecklist: function() {
    wx.switchTab({ url: '/pages/checklist/checklist' });
  }
});
