var stagesData = require('../../data/stages.js');
var prepData = require('../../data/preparation.js');
var sfData = require('../../data/softFurnishing.js');
var todoStore = require('../../data/todoStore.js');

// 施工阶段子阶段详情数据
var subStageDetails = {
  // ===== 毛坯房/二手房通用 =====
  'sub_sd': {
    what_to_do: [
      '现场定位交底：与水电工、设计师三方确认所有开关、插座、水龙头、下水口位置',
      '墙面地面开槽布管，强弱电分管分色（红色强电、蓝色弱电）',
      '水管热熔连接，冷热水管左热右冷，建议水管走顶便于检修',
      '大功率电器（空调/烤箱/即热热水器）单独回路，使用4平方国标铜线',
      '普通插座2.5平方线、照明1.5平方线，管内导线无接头',
      '水路打压测试，电路摇表测绝缘电阻，拍照留存管线走向图'
    ],
    how_to_check: [
      '强弱电线管平行间距≥30cm，交叉处包锡箔纸屏蔽',
      '冷热水管间距≥15cm，花洒水口中心间距15cm且水平',
      '打压0.8MPa保压30分钟，压降≤0.05MPa无渗漏',
      '活线工艺：管内电线可顺畅抽动，16管穿线不超过3根（2.5平方）',
      '线管转角大弧弯，弯曲半径≥6倍管径，禁止90度直角',
      '承重墙未开横槽，线管间距≥1cm便于封槽填实'
    ],
    next_prepare: ['预约防水施工', '确认瓷砖款式和数量', '准备地漏和门槛石'],
    trade: '水电'
  },
  'sub_fc': {
    what_to_do: [
      '核对型材品牌型号与合同一致，游标卡尺实测壁厚≥1.4mm（高层建议≥1.8mm）',
      '确认玻璃为3C认证钢化中空玻璃（5+12A+5或以上），铝隔条一体折弯无接缝',
      '验证隔热条为PA66 GF25尼龙（非PVC），截面蜂窝状、打火机灼烧冒白烟离火即灭',
      '窗框水平垂直校正，水平偏差≤2mm/m、对角线差≤3mm，打胶固定前完成',
      '膨胀螺丝打入实心墙体，角部15cm内1颗、直线段≤50cm一颗，严禁打在保温层',
      '窗框与墙体缝隙15-25mm，发泡剂连续饱满填充，固化后齐平切割不按压',
      '外侧打中性硅酮耐候胶（严禁酸性胶），胶缝5-8mm宽连续无气泡断点',
      '外窗台做外低内高排水坡（坡度≥2%），贴砖时同步做出坡度'
    ],
    how_to_check: [
      '型材壁厚：游标卡尺多点测量主受力部位（中梃、边框），≥1.4mm为合格',
      '玻璃3C认证：每块玻璃角落激光喷码CCC，钥匙刮不掉为真钢化',
      '密封胶条：A4纸夹入窗缝关闭后抽不动为密封合格，转角处无断裂脱槽',
      '排水孔：窗框下侧内外各一个，向轨道倒水观察是否迅速排出、内侧无渗水',
      '五金件：反复开关10次以上无卡顿异响，锁闭后晃动窗扇间隙均匀',
      '水平垂直：水平仪贴靠窗框，水平/垂直偏差均≤2mm',
      '淋水试验：水管距窗外50cm喷淋10分钟，室内侧无渗水水珠',
      '隔音测试：关窗后噪音明显降低，临街房可用手机分贝App对比',
      '安全配件：窗台<90cm须装护栏或限位器（开启≤10cm），高层外开窗装防坠绳'
    ],
    next_prepare: [
      '确认卫生间防水方案和材料',
      '预约防水施工进场',
      '准备地漏、门槛石和防水涂料'
    ],
    trade: '封窗'
  },
  'sub_fs': {
    what_to_do: [
      '基层清理找平，阴阳角做圆弧处理，管根地漏处加强处理',
      '涂刷防水涂料2-3遍，每遍干透再刷下一遍，涂刷方向垂直交叉',
      '淋浴区墙面防水高度≥1.8m，其他区域≥1.5m，邻接衣柜区域建议刷至顶面',
      '门口做挡水条，门槛石处防水要到位，防止水外溢',
      '闭水试验48小时，蓄水深度≥2cm，去楼下查看天花板无渗漏'
    ],
    how_to_check: [
      '闭水试验48小时，楼下天花板及自家墙面无渗水印',
      '淋浴区防水高度≥1.8m，厨房阳台≥30cm',
      '防水层厚度≥1.5mm，涂膜不起泡不流淌',
      '管根、地漏、阴阳角等细部处理到位无遗漏',
      '门槛石处防水已做，防止卫生间水流外溢'
    ],
    next_prepare: ['确认瓷砖到货', '预约瓦工进场', '准备地漏和角阀'],
    trade: '防水'
  },
  'sub_wg': {
    what_to_do: [
      '包立管：下水管包隔音棉后用红砖/瓷砖包裹，留检修口',
      '墙面拉毛处理增加粘接力，防水保护层施工',
      '贴砖前排版预铺，确认花砖位置、墙地对缝、地漏居中',
      '先贴墙砖后贴地砖（墙压地工艺），留缝1.5-2mm用十字卡固定',
      '安装地漏（低于地面1-2mm）、窗台石、门槛石（高于地面5mm）',
      '卫生间地面找坡度2%，地漏处为最低点'
    ],
    how_to_check: [
      '地砖空鼓率0%（地面承重不允许空鼓），墙砖空鼓率≤5%',
      '平整度≤2mm（2m靠尺检测），相邻砖高低差≤0.5mm',
      '阴阳角方正度≤3mm，阳角做海棠角（45°拼接）无崩瓷',
      '卫生间排水坡度2%，泼水3秒内汇入地漏无积水',
      '地漏低于地面1-2mm，门槛石高于地面5mm',
      '开孔方正无崩瓷，花洒水口水平对齐误差≤1mm'
    ],
    next_prepare: ['预约木工测量', '确认吊顶方案', '准备板材'],
    trade: '瓦工'
  },
  'sub_blg': {
    what_to_do: [
      '下水管包裹隔音棉（满铺环保材质），减少水流噪音',
      '红砖/轻体砖/瓷砖包管，留检修口便于后期维修',
      '包管表面找平，与墙面齐平便于贴砖'
    ],
    how_to_check: [
      '包管牢固无松动，隔音棉满铺无遗漏',
      '检修口位置合理（正对检修部位），尺寸约30×30cm',
      '包管表面平整，与墙面过渡自然',
      '包管前确认下水管无渗漏'
    ],
    next_prepare: ['贴砖施工', '确认瓷砖到货'],
    trade: '包立管'
  },
  'sub_cts': {
    what_to_do: [
      '测量窗台、门口尺寸，定制窗台石（石英石）和门槛石（花岗岩）',
      '瓦工贴砖时同步安装，窗台石选耐磨耐晒材质',
      '门槛石高于地面5mm，防止卫生间水外溢',
      '安装固定后打防霉胶收缝'
    ],
    how_to_check: [
      '窗台石水平无翘曲，表面无划痕裂纹',
      '门槛石高于地面5mm，与瓷砖过渡平顺',
      '接缝打防霉密封胶，连续无断点',
      '石材无色差，与样品一致'
    ],
    next_prepare: ['预约木工', '确认吊顶方案'],
    trade: '窗台石门槛石'
  },
  'sub_mf': {
    what_to_do: [
      '清理砖缝至3-5mm深度，确保无水泥渣残留',
      '填缝打底（可选），保证美缝剂粘结力',
      '打美缝剂，压缝刮平，清理余料',
      '施工后24小时内不沾水'
    ],
    how_to_check: [
      '美缝饱满无气泡，与砖面齐平或微凹≤0.3mm',
      '颜色均匀无色差，光泽一致',
      '无污染砖面，缝隙边缘整齐',
      '阴阳角、地漏周边等细部处理到位'
    ],
    next_prepare: ['预约木工', '确认吊顶方案', '准备板材'],
    trade: '美缝'
  },
  'sub_mg': {
    what_to_do: [
      '弹线定位：标高线、龙骨分格线、柜体轮廓线，尺寸反复复核',
      '吊顶龙骨安装：轻钢龙骨主骨间距≤80cm、副骨≤30cm，吊杆间距≤90cm',
      '石膏板封面：转角用L型整板（7字板）禁止拼接，拼接处开V型槽',
      '窗帘盒制作：木工板打底（厚度18mm），单轨≥10cm双轨≥20cm',
      '柜体基层制作：螺丝+连接件固定，全程靠尺找平，高柜固定防倾倒',
      '射灯开孔：直径7cm、离墙15cm、间距90-110cm，用开孔器开孔'
    ],
    how_to_check: [
      '轻钢龙骨间距合规，吊顶牢固无松动，手摇无异响',
      '转角L型整板无接缝，石膏板V型槽填嵌缝石膏+贴防裂绷带',
      '螺丝做防锈处理（点涂防锈漆），钉间距≤20cm',
      '垂直度平整度≤2mm，柜体四角方正',
      '窗帘盒尺寸符合单/双轨要求，木工板满铺打底',
      '射灯开孔位置准确，厨卫用耐水石膏板（绿色）'
    ],
    next_prepare: ['预约油漆工', '确认乳胶漆色号', '准备网格布和角条'],
    trade: '木工'
  },
  'sub_yq': {
    what_to_do: [
      '刷墙固（界面剂）增强粘结力，石膏找平处理大面积不平',
      '阴阳角安装PVC角条，新旧墙交接、水电开槽处挂玻纤网防裂',
      '刮腻子2-3遍，每遍干透再刮（约24小时），薄批多层单次≤1mm',
      '240-320目砂纸打磨，灯光侧照检查无波浪纹',
      '涂刷抗碱底漆1遍，干透后涂刷面漆2遍，薄刷多遍避免流挂'
    ],
    how_to_check: [
      '墙面平整度≤3mm（2m靠尺），阴阳角方正≤3mm',
      '侧光（手电45°斜照）无波浪纹、砂眼、打磨痕',
      '手感顺滑无颗粒，色泽均匀无色差，无流挂刷痕',
      '腻子不掉粉（指甲刮无大量粉末），无空鼓起皮',
      '阴阳角顺直，开槽处、新旧墙交接无发丝裂纹',
      '乳胶漆兑水≤10%（深色漆≤5%），无透底漏刷'
    ],
    next_prepare: ['预约橱柜复测', '确认木门尺寸', '准备五金件'],
    trade: '油漆'
  },

  // ===== 安装工程 =====
  'sub_cwd': {
    what_to_do: [
      '测量厨卫尺寸，确认吊顶方案（铝扣板/集成吊顶）',
      '安装龙骨框架，固定牢固',
      '安装铝扣板/集成扣板，板缝均匀',
      '安装浴霸、排风扇，接排气管到位',
      '大型灯具单独吊杆固定，不直接压在扣板上'
    ],
    how_to_check: [
      '吊顶平整无翘曲，板缝均匀一致',
      '浴霸固定牢固，排气管接出室外',
      '扣板与墙面收边条贴合无缝隙',
      '预留检修口（如有需要）位置合理',
      '吊顶高度符合设计，不压抑'
    ],
    next_prepare: ['预约橱柜安装', '预约灯具安装'],
    trade: '厨卫吊顶'
  },
  'sub_dzg': {
    what_to_do: [
      '衣柜/鞋柜/电视柜/书柜等定制柜体进场安装',
      '柜体框架组装，靠墙固定防倾倒',
      '安装柜门、抽屉，调试五金件（铰链/导轨）',
      '底部做防潮处理，与墙面贴合处收边打胶'
    ],
    how_to_check: [
      '柜体水平垂直误差≤2mm，四角方正',
      '柜门缝隙均匀1.5-2mm，开关顺畅无异响',
      '抽屉推拉顺滑，五金阻尼正常',
      '高柜已固定防倾倒，底部防潮到位',
      '与墙面贴合无缝隙，收边打胶整齐'
    ],
    next_prepare: ['预约地板安装', '预约木门安装'],
    trade: '定制家具安装'
  },
  'sub_cg': {
    what_to_do: ['复尺核对尺寸', '柜体框架组装', '台面安装固定', '五金件调试', '打胶收缝'],
    how_to_check: ['柜体水平垂直误差≤2mm', '柜门缝隙均匀（1.5~2mm）开关顺畅', '台面与墙面接缝打防霉硅胶', '铰链阻尼正常无异响', '水槽下水试漏无渗漏'],
    next_prepare: ['预约厨房电器安装（烟机/灶具/洗碗机）', '清理安装包装垃圾', '保护台面避免划痕'],
    trade: '橱柜安装'
  },
  'sub_men': {
    what_to_do: ['门套定位固定', '打发泡胶填充', '门扇合页安装', '门锁调试', '打胶密封'],
    how_to_check: ['门套对角线误差≤2mm，垂直水平校正', '门扇与地面留缝8-10mm（卫生间10-15mm）', '开关顺畅能停在45°不自动开合', '合页装3个（高门必须）', '门套与墙面打防霉密封胶'],
    next_prepare: ['锁具钥匙分类收好', '木门一周内尽量少频繁开关', '预约地板安装（先装门后铺地板）'],
    trade: '木门安装'
  },
  'sub_db': {
    what_to_do: ['地面基层清理', '铺设防潮膜（重叠5cm）', '地板错缝铺装', '安装踢脚线', '收边处理'],
    how_to_check: ['墙面与地板预留8-10mm伸缩缝（防起拱）', '行走无异响、无明显空鼓', '地板拼接缝隙≤0.5mm，表面平整', '踢脚线与墙面无缝隙，安装牢固'],
    next_prepare: ['清理地板缝隙木屑，打玻璃胶收边', '通风2-3天再频繁走动', '预约开荒保洁'],
    trade: '地板安装'
  },
  'sub_kg': {
    what_to_do: ['接线（火线进开关零线进灯）', '固定底盒', '安装面板', '通电测试'],
    how_to_check: ['所有开关插座逐个测试通电正常', '开关控制对应正确，没有错位', '面板安装端正不歪斜，与墙面无缝隙', '卫生间插座带防溅盒'],
    next_prepare: ['配电箱贴回路标识贴纸', '预留灯具电源线整理收好', '预约灯具安装'],
    trade: '开关插座安装'
  },
  'sub_dj': {
    what_to_do: ['定位开孔', '固定底座/支架', '接线', '安装灯具主体', '调试亮度'],
    how_to_check: ['吊灯必须用膨胀螺栓固定（不能只拧石膏板）', '接线牢固绝缘包裹到位', '灯具水平端正无倾斜', '所有光源点亮正常，开关控制正确'],
    next_prepare: ['保留包装纸箱（退换备用）', '清理安装垃圾', '预约卫浴安装'],
    trade: '灯具安装'
  },
  'sub_wy': {
    what_to_do: ['马桶安装（打玻璃胶固定）', '花洒龙头安装', '浴室柜安装', '下水连接', '试水'],
    how_to_check: ['马桶摆正不晃动，底部一圈打防霉胶', '所有水路接头无渗漏（观察30分钟）', '花洒出水均匀，冷热调节正常', '下水排水顺畅无堵塞、无返水'],
    next_prepare: ['测试按键冲水正常', '配件（软管、角阀）收好', '开荒保洁前做好成品保护'],
    trade: '卫浴安装'
  },
  'sub_cl': {
    what_to_do: ['轨道/罗马杆固定', '挂窗帘布', '挂钩调节高度', '拉动测试'],
    how_to_check: ['轨道安装牢固（用膨胀螺丝，不能只用塑料塞）', '拉动窗帘顺畅无卡顿', '窗帘长度合适（落地款离地面1-2cm）', '开合到位无倾斜'],
    next_prepare: ['清理包装垃圾', '检查窗帘挂钩牢固', '软装家具进场前做好防尘'],
    trade: '窗帘安装'
  },

  // ===== 收尾入住 =====
  'sub_bj': {
    what_to_do: ['建筑垃圾清运', '全屋顶面墙面吸尘', '玻璃门窗清洁', '橱柜内部清理', '瓷砖地面清洗'],
    how_to_check: ['玻璃内外无胶渍无水痕，透光清晰', '瓷砖缝隙无水泥残留，手摸无颗粒', '橱柜衣柜内部无灰尘和施工垃圾', '开关面板无水泥灰和油漆点', '地漏口无水泥渣堵塞'],
    next_prepare: ['家具进场前修补墙面小磕碰', '检查美缝有无脱落及时修补', '打胶修补橱柜/卫浴缝隙'],
    trade: '保洁'
  },
  'sub_tf': {
    what_to_do: ['开窗开门通风（每天8-12小时）', '衣柜抽屉全部打开', '放置活性炭/绿植辅助吸附', '风扇加速空气对流'],
    how_to_check: ['连续通风至少30天（夏季温度高可缩短）', '关闭门窗2小时后进入无明显刺鼻异味', '找CMA机构检测，甲醛≤0.1mg/m³达标'],
    next_prepare: ['检测达标后再安排家具进场', '入住后仍保持每天通风1-2小时', '活性炭每月更换一次'],
    trade: '通风'
  },
  'sub_rz': {
    what_to_do: ['先大件后小件顺序进场（床→沙发→衣柜→饰品）', '按设计图纸定位摆放', '连接电源测试家电', '清洁软装灰尘'],
    how_to_check: ['家具尺寸与空间匹配，开门走位无碰撞', '家电安装固定牢固，功能测试正常', '墙面地面搬运过程无磕碰划痕', '风格色彩协调统一（主色调不超过3种）'],
    next_prepare: ['做好入住前最后一次通风', '整理保存所有保修卡发票', '预约空气质量检测，达标后入住'],
    trade: '软装'
  },

  // ===== 局部装修专属 =====
  'sub_p_kj': {
    what_to_do: ['确定需要翻新的空间', '测量空间尺寸', '确认改造范围', '列出保留和更换清单'],
    how_to_check: ['改造范围已明确', '尺寸数据已记录', '保留项目已标注'],
    next_prepare: ['联系施工方报价', '确认材料清单', '预约成品保护'],
    trade: '开工准备'
  },
  'sub_p_fa': {
    what_to_do: ['确认局部改造方案', '选定材料和颜色', '确认水电点位调整', '确认工期和预算'],
    how_to_check: ['方案已确认签字', '材料已选定', '预算已确认'],
    next_prepare: ['购买材料', '预约施工', '准备成品保护材料'],
    trade: '开工准备'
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
    prepCollapsed: {},
    // 软装清单专用
    isSoftFurnishing: false,
    sfCategories: [],
    sfCollapsed: {},
    sfProgress: { total: 0, completed: 0 },
    // 软装清单自定义弹窗
    showSfPopup: false,
    sfPopupPriority: 'must',
    sfPopupName: '',
    sfPopupCatId: '',
    sfPopupCanConfirm: false,
    // 吐槽数量（该子阶段相关）
    tucaoCount: 0,
    // 自定义子阶段
    isCustom: false,
    // 内容编辑弹窗
    showContentEditor: false,
    editWhatToDo: '',
    editHowToCheck: '',
    editNextPrepare: '',
    editTrade: '',
    // 开工日期录入弹窗（首次开始施工 / 前期准备标记完成时触发）
    showStartPopup: false,
    startPopupDate: '',      // 用户选择的开工日期（YYYY-MM-DD）
    startPopupToday: '',     // 今天日期，用于picker的end
    startPopupDefault: '',   // 默认日期（今天）
    startPopupAction: ''     // 待执行动作：'startSub' 或 'completePrep'
  },

  onLoad: function(options) {
    var stageId = options.stageId || '';
    var subId = options.subId || '';
    var isPrep = options.isPrep === '1';
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var stages = stagesData.getStages(type, true);  // 包含自定义子阶段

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

    // 自定义子阶段：加载用户编辑的内容
    var isCustom = subStage && subStage.custom === true;
    var customContent = null;
    if (isCustom) {
      var customSub = stagesData.getCustomSubStage(type, subId);
      if (customSub && customSub.content) {
        customContent = customSub.content;
      }
    }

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
        subStage: subStage || { id: 'sub_yf', name: '开工准备', icon: '📋' },
        stageName: '开工准备',
        isPrep: true,
        prepSubStages: prepSubStages,
        prepNextPreparations: prepData.nextPreparations,
        prepCollapsed: prepCollapsed,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 软装清单阶段
    if (subId === 'sub_rz') {
      var sfCategories = sfData.getCategoriesWithSpending();
      var sfCollapsed = {};
      sfCategories.forEach(function(cat) {
        sfCollapsed[cat.id] = false; // 默认展开
      });
      var sfProgress = sfData.getProgress();
      this.setData({
        stageId: stageId,
        subId: subId,
        subStage: subStage || { id: 'sub_rz', name: '软装', icon: '🛋️' },
        stageName: stageName,
        isSoftFurnishing: true,
        sfCategories: sfCategories,
        sfCollapsed: sfCollapsed,
        sfProgress: sfProgress,
        status: 'current',
        dayCount: this._calcDayCount()
      });
      return;
    }

    // 施工阶段
    var details;
    if (isCustom && customContent) {
      // 自定义子阶段：使用用户编辑的内容
      details = {
        what_to_do: customContent.what_to_do || [],
        how_to_check: customContent.how_to_check || [],
        next_prepare: customContent.next_prepare || [],
        trade: customContent.trade || subStage.name
      };
    } else if (isCustom) {
      // 自定义子阶段但无内容
      details = { what_to_do: [], how_to_check: [], next_prepare: [], trade: subStage.name };
    } else {
      // 系统子阶段：使用预设详情
      details = subStageDetails[subId] || { what_to_do: [], how_to_check: [], next_prepare: [], trade: '' };
    }

    // 从新模型读取状态
    var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var status = subStageStatus[subId] || 'pending';

    var dayCount = 0;
    if (status === 'in_progress') {
      dayCount = this._calcDayCount();
    }

    this.setData({
      stageId: stageId,
      subId: subId,
      subStage: subStage,
      stageName: stageName,
      details: details,
      status: status,
      dayCount: dayCount,
      isCustom: isCustom
    });

    // 查询该子阶段相关吐槽数量
    this._loadTucaoCount(stageName, subStage ? subStage.name : '');
  },

  onShow: function() {
    // 刷新软装清单花费数据
    if (this.data.isSoftFurnishing) {
      var sfCategories = sfData.getCategoriesWithSpending();
      var sfProgress = sfData.getProgress();
      this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
    }
    // 刷新子阶段状态（可能从其他页面回退后状态已变化）
    if (!this.data.isPrep && !this.data.isSoftFurnishing && this.data.subId) {
      var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
      var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
      var status = subStageStatus[this.data.subId] || 'pending';
      var dayCount = status === 'in_progress' ? this._calcDayCount() : 0;
      if (status !== this.data.status) {
        this.setData({ status: status, dayCount: dayCount });
      }
    }
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  _calcDayCount: function() {
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      return Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
    }
    return 1;
  },

  // ===== 子阶段状态操作 =====

  // 开始施工：pending → in_progress
  onStartSubStage: function() {
    var that = this;
    var subName = that.data.subStage.name;
    // 首次开始施工（progress_start_date 未设置）→ 弹窗录入开工日期
    // 已有开工日期 → 简单确认
    if (!wx.getStorageSync('progress_start_date')) {
      that._openStartPopup('startSub');
    } else {
      wx.showModal({
        title: '确认开始',
        content: '确定开始"' + subName + '"施工吗？',
        confirmColor: '#D97706',
        success: function(res) {
          if (res.confirm) {
            that._applyStartSubStage();
          }
        }
      });
    }
  },

  // 打开开工日期录入弹窗
  // action: 'startSub'（开始施工）或 'completePrep'（前期准备标记完成）
  _openStartPopup: function(action) {
    var now = new Date();
    var todayStr = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    this.setData({
      showStartPopup: true,
      startPopupAction: action,
      startPopupDate: todayStr,
      startPopupDefault: todayStr,
      startPopupToday: todayStr
    });
  },

  // 开工日期picker变化
  onStartPopupDateChange: function(e) {
    this.setData({ startPopupDate: e.detail.value });
  },

  // 取消开工日期录入 → 关闭弹窗
  onCancelStartPopup: function() {
    this.setData({ showStartPopup: false, startPopupAction: '' });
  },

  // 阻止冒泡
  stopStartPopup: function() {},

  // 确认开工日期 → 按action分发
  onConfirmStartPopup: function() {
    var that = this;
    var action = that.data.startPopupAction;
    var startDate = that.data.startPopupDate;
    if (action === 'startSub') {
      var subName = that.data.subStage.name;
      wx.showModal({
        title: '确认开始',
        content: '开工日期：' + startDate + '\n确定开始"' + subName + '"施工吗？',
        confirmColor: '#D97706',
        success: function(res) {
          if (res.confirm) {
            wx.setStorageSync('progress_start_date', startDate);
            that.setData({ showStartPopup: false, startPopupAction: '' });
            that._applyStartSubStage();
          }
        }
      });
    } else if (action === 'completePrep') {
      wx.showModal({
        title: '确认完成',
        content: '开工日期：' + startDate + '\n确认开工准备已完成？完成后将进入水电瓦工阶段',
        confirmColor: '#00B894',
        success: function(res) {
          if (res.confirm) {
            wx.setStorageSync('progress_start_date', startDate);
            that.setData({ showStartPopup: false, startPopupAction: '' });
            that._applyCompletePrep();
          }
        }
      });
    }
  },

  // 执行开始施工（更新状态+UI）
  _applyStartSubStage: function() {
    this._updateSubStageStatus('in_progress');
    // 若开始的子阶段不属于前期准备（stage_1），则自动把前期准备的所有 pending 子阶段标记为已完成
    // （开工后前期准备必然完成，避免半路接入用户漏标导致前期准备仍显示"待开始"）
    if (this.data.stageId !== 'stage_1') {
      this._autoCompletePrepIfPending();
    }
    this.setData({ status: 'in_progress', dayCount: this._calcDayCount() });
    wx.showToast({ title: '已开始', icon: 'success' });
    // V1.10 自动生成系统待办（从该子阶段 what_to_do / next_prepare 提取，去重）
    this._generateSystemTodos();
  },

  // V1.10 子阶段开始时自动生成系统待办
  _generateSystemTodos: function() {
    var details = this.data.details;
    if (!details) return;
    var whatToDo = details.what_to_do || [];
    var nextPrepare = details.next_prepare || [];
    if (whatToDo.length === 0 && nextPrepare.length === 0) return;
    var subStage = this.data.subStage || {};
    todoStore.generateSystemTodos({
      stage_id: this.data.stageId || '',
      sub_stage_id: this.data.subId || '',
      stage_name: this.data.stageName || '',
      sub_stage_name: subStage.name || '',
      what_to_do: whatToDo,
      next_prepare: nextPrepare
    }, function(res) {
      if (res && res.ok && res.created > 0) {
        console.log('已生成 ' + res.created + ' 条系统待办');
      }
    });
  },

  // 自动把前期准备（stage_1）的所有 pending 子阶段标记为已完成
  _autoCompletePrepIfPending: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var stages = stagesData.getStages(type);
    var changed = false;
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].id === 'stage_1') {
        var subs = stages[i].sub_stages || [];
        for (var j = 0; j < subs.length; j++) {
          var sid = subs[j].id;
          if (!subStageStatus[sid] || subStageStatus[sid] === 'pending') {
            subStageStatus[sid] = 'completed';
            changed = true;
          }
        }
        break;
      }
    }
    if (changed) {
      wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
      getApp().pushAllToCloud();
    }
  },

  // 标记完成：in_progress → completed
  onCompleteSubStage: function() {
    var that = this;
    wx.showModal({
      title: '确认完成',
      content: '确定"' + that.data.subStage.name + '"已完成？',
      confirmColor: '#059669',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('completed');
          that.setData({ status: 'completed' });
          wx.showToast({ title: '已完成', icon: 'success' });
        }
      }
    });
  },

  // 回退到待开始：completed/in_progress → pending
  onRevertToPending: function() {
    var that = this;
    wx.showModal({
      title: '确认回退',
      content: '确定将"' + that.data.subStage.name + '"回退到待开始状态？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('pending');
          that.setData({ status: 'pending', dayCount: 0 });
          wx.showToast({ title: '已回退', icon: 'success' });
        }
      }
    });
  },

  // 取消开始：in_progress → pending
  onCancelSubStage: function() {
    var that = this;
    wx.showModal({
      title: '确认取消',
      content: '确定取消"' + that.data.subStage.name + '"的进行中状态？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          that._updateSubStageStatus('pending');
          that.setData({ status: 'pending', dayCount: 0 });
          wx.showToast({ title: '已取消', icon: 'success' });
        }
      }
    });
  },

  // 更新子阶段状态并持久化（同步云端）
  _updateSubStageStatus: function(newStatus) {
    var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    subStageStatus[this.data.subId] = newStatus;
    wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    getApp().pushAllToCloud();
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

  // 软装清单：折叠分类
  toggleSfCollapse: function(e) {
    var catId = e.currentTarget.dataset.catId;
    var sfCollapsed = this.data.sfCollapsed;
    sfCollapsed[catId] = !sfCollapsed[catId];
    this.setData({ sfCollapsed: sfCollapsed });
  },

  // 软装清单：切换勾选状态
  toggleSfItem: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    sfData.toggleItem(itemId);
    var sfCategories = sfData.getCategoriesWithSpending();
    var sfProgress = sfData.getProgress();
    this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
  },

  // 软装清单：切换花费明细展开
  toggleSpendingDetail: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    var sfCategories = this.data.sfCategories;
    for (var i = 0; i < sfCategories.length; i++) {
      var items = sfCategories[i].items;
      for (var j = 0; j < items.length; j++) {
        if (items[j].id === itemId) {
          items[j].spendingExpanded = !items[j].spendingExpanded;
          break;
        }
      }
    }
    this.setData({ sfCategories: sfCategories });
  },

  // 软装清单：跳转记账添加页（详细记账入口）
  goToBookkeeping: function(e) {
    var itemId = e.currentTarget.dataset.itemId;
    var itemName = e.currentTarget.dataset.itemName || '';
    wx.navigateTo({
      url: '/pages/bookkeeping/add?sfItemId=' + encodeURIComponent(itemId) +
           '&sfItemName=' + encodeURIComponent(itemName)
    });
  },

  // 软装清单：添加自定义项 - 打开弹窗
  onAddSfItem: function(e) {
    var catId = e.currentTarget.dataset.catId;
    this.setData({
      showSfPopup: true,
      sfPopupPriority: 'must',
      sfPopupName: '',
      sfPopupCatId: catId,
      sfPopupCanConfirm: false
    });
  },

  // 软装弹窗：选择优先级
  onSelectSfPriority: function(e) {
    this.setData({ sfPopupPriority: e.currentTarget.dataset.priority });
  },

  // 软装弹窗：输入名称
  onSfPopupInput: function(e) {
    this.setData({
      sfPopupName: e.detail.value,
      sfPopupCanConfirm: !!(e.detail.value || '').trim()
    });
  },

  // 软装弹窗：确认添加
  confirmSfItem: function() {
    var name = (this.data.sfPopupName || '').trim();
    if (!name) return;
    var catId = this.data.sfPopupCatId;
    var priority = this.data.sfPopupPriority || 'must';
    this.closeSfPopup();
    sfData.addCustomItem(catId, name, priority);
    var sfCategories = sfData.getCategoriesWithSpending();
    var sfProgress = sfData.getProgress();
    this.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
    wx.showToast({ title: '已添加', icon: 'success' });
  },

  // 软装弹窗：关闭
  closeSfPopup: function() {
    this.setData({ showSfPopup: false });
  },

  // 软装清单：删除自定义项
  onRemoveSfItem: function(e) {
    var catId = e.currentTarget.dataset.catId;
    var itemId = e.currentTarget.dataset.itemId;
    var that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定删除这个自定义项吗？',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          sfData.removeCustomItem(catId, itemId);
          var sfCategories = sfData.getCategoriesWithSpending();
          var sfProgress = sfData.getProgress();
          that.setData({ sfCategories: sfCategories, sfProgress: sfProgress });
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  // 前期准备阶段：标记完成
  completePrep: function() {
    var that = this;
    // 首次标记前期准备完成（progress_start_date 未设置）→ 弹窗录入开工日期
    // 已有开工日期 → 简单确认
    if (!wx.getStorageSync('progress_start_date')) {
      that._openStartPopup('completePrep');
    } else {
      wx.showModal({
        title: '确认完成',
        content: '确认开工准备已完成？完成后将进入水电瓦工阶段',
        confirmColor: '#00B894',
        success: function(res) {
          if (res.confirm) {
            that._applyCompletePrep();
          }
        }
      });
    }
  },

  // 执行前期准备标记完成
  _applyCompletePrep: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    // 将前期准备阶段(stage_1)的所有子阶段标记为已完成
    var stages = stagesData.getStages(type);
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].id === 'stage_1') {
        for (var j = 0; j < stages[i].sub_stages.length; j++) {
          subStageStatus[stages[i].sub_stages[j].id] = 'completed';
        }
        break;
      }
    }
    wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    // 清理旧模型残留数据
    wx.removeStorageSync('currentStageIndex');
    wx.removeStorageSync('currentSubIndex');
    getApp().pushAllToCloud();
    wx.switchTab({
      url: '/pages/progress/index'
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
    var trade = this.data.details ? this.data.details.trade : null;
    var app = getApp();
    app.globalData.targetChecklistTrade = trade;
    wx.switchTab({ url: '/pages/checklist/checklist' });
  },

  // 跳转记账（带入当前子阶段信息）
  goToBookkeepingForSub: function() {
    var stageName = this.data.stageName || '';
    var subName = this.data.subStage ? this.data.subStage.name : '';
    // 自定义子阶段在记账中统归"其他"分类，仅保留阶段
    var category = this.data.isCustom ? '其他' : subName;
    var note = subName;
    var url = '/pages/bookkeeping/add?stage=' + encodeURIComponent(stageName) +
              '&category=' + encodeURIComponent(category) +
              '&note=' + encodeURIComponent(note);
    wx.navigateTo({ url: url });
  },

  // 跳转吐槽（通过全局变量传递筛选条件）
  // tucaoEnabled=false 时显示友好提示，=true 时恢复跳转
  goToTucaoForSub: function() {
    var app = getApp();
    if (app.globalData.tucaoEnabled) {
      var stageName = this.data.stageName || '';
      var subName = this.data.subStage ? this.data.subStage.name : '';
      // 自定义子阶段不传 subStage，仅按阶段筛选
      app.globalData.tucaoFilter = {
        stage: stageName,
        subStage: this.data.isCustom ? '' : subName
      };
      wx.switchTab({ url: '/pages/tucao/index' });
    } else {
      app.showFeatureComingSoon(
        '吐槽功能升级中',
        '「吐槽模块」正在升级为更有温度的装修人踩坑交流互助社区，完成后会重新开放，敬请期待后续版本~'
      );
    }
  },

  // 查询该子阶段相关吐槽数量
  _loadTucaoCount: function(stageName, subName) {
    if (!stageName || !subName) return;
    var app = getApp();
    if (!wx.cloud || app.globalData.cloudAvailable === false) return;
    var that = this;
    try {
      var db = wx.cloud.database();
      var _ = db.command;
      // 兼容新旧数据：subStage 字段匹配 或 旧数据 stage 字段存子阶段名
      db.collection('tucao_posts').where(_.and([
        { status: 'normal' },
        _.or([
          { subStage: subName },
          { stage: subName }
        ])
      ])).count().then(function(res) {
        if (that._isUnloaded) return;
        if (res && res.total !== undefined) {
          // 注意：这里用当前页面对象设置数据
          var pages = getCurrentPages();
          var cur = pages[pages.length - 1];
          if (cur && cur.setData) {
            cur.setData({ tucaoCount: res.total });
          }
        }
      }).catch(function(err) {
        console.log('查询吐槽数量失败', err);
      });
    } catch (e) {
      console.log('云数据库查询异常', e);
    }
  },

  // ===== 自定义子阶段：编辑内容 =====

  // 打开内容编辑弹窗
  openContentEditor: function() {
    var d = this.data.details || {};
    this.setData({
      showContentEditor: true,
      editWhatToDo: (d.what_to_do || []).join('\n'),
      editHowToCheck: (d.how_to_check || []).join('\n'),
      editNextPrepare: (d.next_prepare || []).join('\n'),
      editTrade: d.trade || (this.data.subStage ? this.data.subStage.name : '')
    });
  },

  // 关闭内容编辑弹窗
  closeContentEditor: function() {
    this.setData({ showContentEditor: false });
  },

  // 输入回调
  onEditWhatToDo: function(e) { this.setData({ editWhatToDo: e.detail.value }); },
  onEditHowToCheck: function(e) { this.setData({ editHowToCheck: e.detail.value }); },
  onEditNextPrepare: function(e) { this.setData({ editNextPrepare: e.detail.value }); },
  onEditTrade: function(e) { this.setData({ editTrade: e.detail.value }); },

  // 保存编辑内容
  saveContent: function() {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var parseLines = function(text) {
      return text.split('\n').map(function(l) { return l.trim(); }).filter(function(l) { return l.length > 0; });
    };
    var content = {
      what_to_do: parseLines(this.data.editWhatToDo),
      how_to_check: parseLines(this.data.editHowToCheck),
      next_prepare: parseLines(this.data.editNextPrepare),
      trade: this.data.editTrade.trim() || (this.data.subStage ? this.data.subStage.name : '')
    };
    stagesData.updateCustomSubStage(type, this.data.subId, { content: content });
    if (typeof getApp().pushAllToCloud === 'function') {
      getApp().pushAllToCloud();
    }
    this.setData({
      showContentEditor: false,
      details: {
        what_to_do: content.what_to_do,
        how_to_check: content.how_to_check,
        next_prepare: content.next_prepare,
        trade: content.trade
      }
    });
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  // 编辑子阶段基本信息（跳转 add-sub 页面）
  editSubInfo: function() {
    wx.navigateTo({
      url: '/pages/progress/add-sub?id=' + this.data.subId + '&stageId=' + this.data.stageId
    });
  },

  // 删除自定义子阶段
  deleteCustomSub: function() {
    var that = this;
    wx.showModal({
      title: '删除子阶段',
      content: '确定删除"' + (that.data.subStage ? that.data.subStage.name : '') + '"？相关进度数据将一并清除。',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          var type = wx.getStorageSync('decoration_type') || 'rough';
          stagesData.deleteCustomSubStage(type, that.data.subId);
          if (typeof getApp().pushAllToCloud === 'function') {
            getApp().pushAllToCloud();
          }
          wx.showToast({ title: '已删除', icon: 'success' });
          setTimeout(function() {
            wx.navigateBack();
          }, 800);
        }
      }
    });
  }
});
