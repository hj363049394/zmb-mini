// 软装采购清单数据
// 优先级：must=入住必备 | recommend=强烈推荐 | optional=可选添置
var softFurnishingData = {
  categories: [
    {
      id: 'cat_kt',
      name: '客厅',
      icon: '🛋️',
      items: [
        { id: 'sf_kt_sf', name: '沙发', priority: 'must', recommend: '布艺可拆洗，高回弹海绵+独立袋装弹簧，三人位带贵妃椅', reason: '客厅核心家具，每天使用频率最高，舒适度直接影响生活品质' },
        { id: 'sf_kt_cj', name: '茶几', priority: 'must', recommend: '带储物功能，圆角设计（有娃家庭必选圆角）', reason: '日常放杯具遥控器，圆角防磕碰，储物减少杂乱' },
        { id: 'sf_kt_dsg', name: '电视柜', priority: 'optional', recommend: '悬浮式不留卫生死角，落地式选带腿15cm以上方便扫地机器人', reason: '根据是否装电视决定，投影方案可省略' },
        { id: 'sf_kt_dt', name: '地毯', priority: 'optional', recommend: '短绒易清洁，防滑底背，选可机洗款', reason: '提升温馨感，但有娃/宠物家庭慎选，清洁成本高' },
        { id: 'sf_kt_gh', name: '挂画/装饰画', priority: 'optional', recommend: '抽象/风景类，画框与家具同色系，挂高1.5-1.8m', reason: '低成本提升空间质感，入住后慢慢挑更合适' }
      ]
    },
    {
      id: 'cat_ws',
      name: '卧室',
      icon: '🛏️',
      items: [
        { id: 'sf_ws_cd', name: '床+床垫', priority: 'must', recommend: '床垫选独立弹簧+乳胶层，硬度适中偏硬，1.8m×2m', reason: '睡眠质量=生活质量，床垫预算别省，偏硬护脊更健康' },
        { id: 'sf_ws_btg', name: '床头柜', priority: 'must', recommend: '带抽屉+USB充电口，高度与床垫齐平', reason: '手机充电+收纳眼镜手机，每天必用' },
        { id: 'sf_ws_cl', name: '窗帘', priority: 'must', recommend: '遮光率≥90%，双层（纱帘+遮光帘），卧室选深色遮光', reason: '周末睡懒觉必备，遮光差严重影响睡眠质量' },
        { id: 'sf_ws_yg', name: '衣柜', priority: 'must', recommend: '顶柜到顶不留缝，内部可调节层板，推拉门省空间', reason: '收纳主力，不到顶留积灰区，层板可调适应不同衣物' },
        { id: 'sf_ws_hzt', name: '梳妆台', priority: 'optional', recommend: '带镜灯，抽屉收纳，尺寸60cm宽以上', reason: '根据使用习惯决定，也可用衣柜内嵌梳妆区替代' }
      ]
    },
    {
      id: 'cat_cf',
      name: '厨房',
      icon: '🍳',
      items: [
        { id: 'sf_cf_bx', name: '冰箱', priority: 'must', recommend: '风冷无霜，双门400L以上，变频省电，预留尺寸量好再买', reason: '⚠️ 内嵌冰箱需在水电阶段前确定型号尺寸，作为橱柜开槽和插座位置依据｜每天必用，直冷需手动除霜很痛苦，容量小不够用' },
        { id: 'sf_cf_yj', name: '烟机灶具', priority: 'must', recommend: '侧吸式油烟机风量≥18m³/min，灶具大火力4.5kW以上', reason: '中式烹饪油烟大，吸力不够满屋油烟味，灶力不够炒菜出水' },
        { id: 'sf_cf_xwj', name: '洗碗机', priority: 'recommend', recommend: '嵌入式13套以上，带烘干+消毒，选带软水系统', reason: '⚠️ 嵌入式洗碗机需在水电阶段预留厨下三孔插座+进水+排水，橱柜开槽需按型号预留｜解放双手争议最小的小家电，用过回不去，13套能洗锅' },
        { id: 'sf_cf_kx', name: '烤箱/蒸箱', priority: 'optional', recommend: '嵌入式蒸烤一体机，容量60L以上，多层烤架，选带预热提示', reason: '⚠️ 内嵌烤箱/蒸箱需在水电阶段预留16A专用回路（功率≥3000W，4平方线），高柜内嵌需在柜内预留插座，蒸箱需接净水管｜烘焙爱好者和有娃家庭推荐，蒸烤一体机省空间' },
        { id: 'sf_cf_ljc', name: '垃圾处理器', priority: 'optional', recommend: '直流电机，马力≥3/4HP，带过载保护，选无线开关款', reason: '⚠️ 垃圾处理器需在水电阶段在水槽下方预留电源+核对下水口匹配（建议预留开关控制位）｜厨余垃圾不再积攒发臭，但无法处理骨头/纤维类' },
        { id: 'sf_cf_wbl', name: '微波炉', priority: 'optional', recommend: '变频微蒸烤一体，省空间多合一', reason: '热饭刚需，但一体机看烹饪习惯，单独微波炉也够用' },
        { id: 'sf_cf_jsq', name: '净水器', priority: 'recommend', recommend: 'RO反渗透，带TDS值显示，400G以上大通量', reason: '⚠️ 厨下净水器需在水槽下方预留进水三通+排水+电源（RO反渗透需电）｜直饮方便烧水壶都省了，比桶装水更经济更安心' }
      ]
    },
    {
      id: 'cat_wy',
      name: '卫浴',
      icon: '🚿',
      items: [
        { id: 'sf_wy_znmt', name: '智能马桶盖', priority: 'recommend', recommend: '即热式（非储热），带座圈加热+妇洗+暖风烘干', reason: '⚠️ 智能马桶需在水电阶段预留马桶旁三孔防溅插座（距地30-40cm）｜冬天坐上去就知道值了，即热比储热卫生不用等加热' },
        { id: 'sf_wy_yjj', name: '浴巾架', priority: 'must', recommend: '电热毛巾架（南方推荐），不锈钢材质', reason: '南方梅雨季毛巾永远干不了，电热款杀菌烘干防霉' },
        { id: 'sf_wy_jg', name: '镜柜', priority: 'must', recommend: '带除雾+LED灯，内部有插座可放吹风机', reason: '洗澡后镜面不起雾，吹风机收纳在柜内台面整洁' },
        { id: 'sf_wy_lyf', name: '淋浴房/浴帘', priority: 'must', recommend: '钢化玻璃≥8mm带防爆膜，或高品质浴帘+挡水条', reason: '干湿分离是卫生间刚需，不分离整个卫生间永远湿漉漉' }
      ]
    },
    {
      id: 'cat_dj',
      name: '大家电',
      icon: '🔌',
      items: [
        { id: 'sf_dj_kt', name: '空调', priority: 'must', recommend: '变频1.5匹起，新一级能效，卧室选静音款≤18dB', reason: '⚠️ 空调需在水电阶段预留专用回路（4平方线）+室内外机电源+冷媒管孔位，中央空调需在吊顶前定位｜变频省电安静，定频忽冷忽热，卧室噪音大影响睡眠' },
        { id: 'sf_dj_xyj', name: '洗衣机', priority: 'must', recommend: '滚筒10kg以上，带烘干功能或洗烘套装', reason: '⚠️ 洗衣机/烘干机需在水电阶段预留上下水+电源+排水，烘干机需预留排气孔，叠放需承重墙固定｜阳台不晾衣提升颜值，阴雨天不愁没衣穿，10kg能洗被套' },
        { id: 'sf_dj_rsq', name: '热水器', priority: 'must', recommend: '燃气热水器16L以上，零冷水功能', reason: '⚠️ 燃气热水器需在水电阶段预留燃气管路+冷热水管+电源+排烟孔，即热式电热水器需16A专用回路｜洗澡不等热水，16L满足一厨一卫同时用，零冷水更舒适' },
        { id: 'sf_dj_ds', name: '电视', priority: 'optional', recommend: '65寸4K，MEMC防抖，HDR，选开机无广告款', reason: '有观影需求必备，否则可用投影替代，不常看可省' },
        { id: 'sf_dj_sdr', name: '扫地机器人', priority: 'recommend', recommend: '激光导航+自动集尘+拖地功能，选带自清洁的', reason: '每天自动清扫，养宠家庭刚需，解放双手省下大量时间' }
      ]
    },
    {
      id: 'cat_zs',
      name: '装饰收纳',
      icon: '🎨',
      items: [
        { id: 'sf_zs_xg', name: '入户挂钩/鞋柜', priority: 'must', recommend: '鞋柜底部留空15cm放常穿鞋，中部留空放钥匙快递', reason: '进门换鞋是每天最高频动作，底部留空避免门口堆鞋' },
        { id: 'sf_zs_snh', name: '收纳盒/抽屉柜', priority: 'must', recommend: '统一色系，可叠放，透明款看内容物', reason: '零碎物品归位才能保持整洁，入住后越住东西越多' },
        { id: 'sf_zs_lz', name: '绿植', priority: 'optional', recommend: '龟背竹/琴叶榕/天堂鸟，懒人选仿真款', reason: '净化空气+空间活力，但需定期浇水养护，没精力选仿真' },
        { id: 'sf_zs_gz', name: '挂钟', priority: 'optional', recommend: '静音机芯，与装修风格搭配', reason: '客厅装饰+实用，但手机也能看时间，非刚需' },
        { id: 'sf_zs_wifi', name: '全屋WiFi', priority: 'recommend', recommend: 'Mesh组网，千兆，每个房间信号满格', reason: '墙多户型单路由必死角，Mesh全屋满格，智能家居基础' }
      ]
    }
  ],

  // 优先级标签配置
  priorityConfig: {
    must: { label: '入住必备', color: '#EF4444', bg: '#FEF2F2' },
    recommend: { label: '强烈推荐', color: '#F97316', bg: '#FFF7ED' },
    optional: { label: '可选添置', color: '#6B7280', bg: '#F3F4F6' }
  },

  // 获取分类列表（带勾选状态）
  getCategoriesWithStatus: function () {
    var completedItems = wx.getStorageSync('sf_completed_items') || [];
    var customItems = wx.getStorageSync('sf_custom_items') || {};
    var categories = this.categories;
    var result = [];
    for (var i = 0; i < categories.length; i++) {
      var cat = categories[i];
      var items = [];
      var completedCount = 0;
      for (var j = 0; j < cat.items.length; j++) {
        var item = cat.items[j];
        var done = completedItems.indexOf(item.id) !== -1;
        if (done) completedCount++;
        items.push({
          id: item.id,
          name: item.name,
          priority: item.priority,
          recommend: item.recommend,
          reason: item.reason,
          completed: done,
          isCustom: false
        });
      }
      // 追加该分类下的自定义项
      var catCustom = customItems[cat.id] || [];
      for (var k = 0; k < catCustom.length; k++) {
        var ci = catCustom[k];
        var ciDone = completedItems.indexOf(ci.id) !== -1;
        if (ciDone) completedCount++;
        items.push({
          id: ci.id,
          name: ci.name,
          priority: ci.priority || 'optional',
          recommend: ci.recommend || '',
          reason: ci.reason || '',
          completed: ciDone,
          isCustom: true
        });
      }
      result.push({
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        items: items,
        completedCount: completedCount,
        totalCount: items.length
      });
    }
    return result;
  },

  // 切换勾选状态
  toggleItem: function (itemId) {
    var completedItems = wx.getStorageSync('sf_completed_items') || [];
    var idx = completedItems.indexOf(itemId);
    if (idx !== -1) {
      completedItems.splice(idx, 1);
    } else {
      completedItems.push(itemId);
    }
    wx.setStorageSync('sf_completed_items', completedItems);
    this.syncToCloud();
    return completedItems;
  },

  // 判断物品是否已勾选
  isItemCompleted: function (itemId) {
    var completedItems = wx.getStorageSync('sf_completed_items') || [];
    return completedItems.indexOf(itemId) !== -1;
  },

  // 获取完成进度
  getProgress: function () {
    var categories = this.getCategoriesWithStatus();
    var total = 0;
    var completed = 0;
    for (var i = 0; i < categories.length; i++) {
      total += categories[i].totalCount;
      completed += categories[i].completedCount;
    }
    return { total: total, completed: completed };
  },

  // 添加自定义项
  addCustomItem: function (catId, name, priority) {
    var customItems = wx.getStorageSync('sf_custom_items') || {};
    if (!customItems[catId]) {
      customItems[catId] = [];
    }
    var customId = 'sf_custom_' + Date.now();
    customItems[catId].push({
      id: customId,
      name: name,
      priority: priority || 'optional'
    });
    wx.setStorageSync('sf_custom_items', customItems);
    this.syncToCloud();
    return customId;
  },

  // 删除自定义项
  removeCustomItem: function (catId, itemId) {
    var customItems = wx.getStorageSync('sf_custom_items') || {};
    if (!customItems[catId]) return;
    var list = customItems[catId];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === itemId) {
        list.splice(i, 1);
        break;
      }
    }
    wx.setStorageSync('sf_custom_items', customItems);
    // 同时清除勾选状态
    var completedItems = wx.getStorageSync('sf_completed_items') || [];
    var idx = completedItems.indexOf(itemId);
    if (idx !== -1) {
      completedItems.splice(idx, 1);
      wx.setStorageSync('sf_completed_items', completedItems);
    }
    this.syncToCloud();
  },

  // 同步到云端
  syncToCloud: function () {
    try {
      var app = getApp();
      if (app && app.syncProgressToCloud) {
        app.syncProgressToCloud();
      }
    } catch (e) {}
  },

  // ========== 记账关联（V1.7新增） ==========

  // 获取所有物品的花费汇总（从记账记录中按sfItemId聚合）
  // 返回 { itemId: { total: Number, records: [{id, amount, date, note}] } }
  getSpendingMap: function () {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var map = {};
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.sfItemId) {
        if (!map[r.sfItemId]) {
          map[r.sfItemId] = { total: 0, records: [] };
        }
        map[r.sfItemId].total += (Number(r.amount) || 0);
        map[r.sfItemId].records.push({
          id: r.id,
          amount: r.amount,
          date: r.date,
          note: r.note || ''
        });
      }
    }
    return map;
  },

  // 获取分类列表（带花费，用于detail页面展示）
  getCategoriesWithSpending: function () {
    var categories = this.getCategoriesWithStatus();
    var spendingMap = this.getSpendingMap();
    for (var i = 0; i < categories.length; i++) {
      var cat = categories[i];
      var catTotal = 0;
      for (var j = 0; j < cat.items.length; j++) {
        var item = cat.items[j];
        var spending = spendingMap[item.id];
        item.spending = spending ? spending.total : 0;
        item.spendingRecords = spending ? spending.records : [];
        item.spendingExpanded = false;
        catTotal += item.spending;
      }
      cat.totalSpending = catTotal;
    }
    return categories;
  },

  // 快速创建记账记录（快捷金额入口）
  quickAddRecord: function (itemId, itemName, amount) {
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    var today = new Date();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    var dateStr = today.getFullYear() + '-' + (month < 10 ? '0' + month : month) + '-' + (day < 10 ? '0' + day : day);

    var record = {
      id: 'book_' + Date.now(),
      amount: Number(amount),
      stage: '软装入住',
      category: '软装',
      date: dateStr,
      note: itemName,
      sfItemId: itemId,
      images: [],
      created_at: new Date().toISOString()
    };
    records.unshift(record);
    wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);

    // 同步到云端 bookkeeping 集合（不再走 user_data 同步链路）
    var app = getApp();
    var openid = app && app.globalData ? app.globalData.openid : '';
    if (app && openid && openid !== 'local_dev_user' && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', {
        type: 'add',
        openid: openid,
        amount: record.amount,
        stage: record.stage,
        stage_id: '',
        category: record.category,
        sub_stage_id: '',
        date: record.date,
        note: record.note,
        images: record.images,
        sfItemId: record.sfItemId
      }).then(function (res) {
        // 用云端 _id 回填本地记录，保证后续 update/delete/认领 能匹配云端记录
        if (res && res.code === 0 && res.record_id) {
          var savedRecords = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
          for (var i = 0; i < savedRecords.length; i++) {
            if (savedRecords[i].id === record.id) {
              savedRecords[i]._id = res.record_id;
              break;
            }
          }
          wx.setStorageSync(typePrefix + '_bookkeepingRecords', savedRecords);
        }
      }).catch(function (err) {
        console.log('软装快捷记账云端同步失败:', err);
      });
    }

    return record;
  }
};

module.exports = softFurnishingData;
