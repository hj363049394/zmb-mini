module.exports = {
  "拆改": {
    icon: "🔨",
    summary: "拆改阶段验收，确保安全合规",
    items: [
      {
        id: "cc_1",
        name: "承重墙未破坏",
        desc: "确认所有承重墙、剪力墙未被拆除或开洞",
        priority: "core",
        why_core: "承重墙拆除会严重影响结构安全，属违法行为",
        inspect_method: "对照原始户型图确认承重墙位置，逐面检查是否有拆除或开洞",
        common_problem: "误拆承重墙或承重墙开洞，影响整栋楼结构安全"
      },
      {
        id: "cc_2",
        name: "拆除范围准确",
        desc: "实际拆除范围与设计图纸一致，无多拆少拆",
        priority: "core",
        why_core: "多拆增加修复成本，少拆影响后续施工，均会导致返工",
        inspect_method: "对照设计图逐面墙核对，拍照留档",
        common_problem: "施工方为图方便扩大拆除范围，或遗漏应拆部分"
      },
      {
        id: "cc_3",
        name: "管线保护完好",
        desc: "原有保留的管线未在拆除中受损",
        priority: "core",
        why_core: "管线损坏会导致漏水、停电、燃气泄漏等安全隐患",
        inspect_method: "拆除前标记保留管线位置，拆除后逐一检查",
        common_problem: "野蛮施工导致暗管破裂，后期才发现漏水"
      },
      {
        id: "cc_4",
        name: "垃圾清运干净",
        desc: "拆除垃圾已全部清运，现场无残留",
        priority: "normal",
        why_core: "",
        inspect_method: "检查角落、阳台、楼道等容易遗漏的位置",
        common_problem: "垃圾长期堆放影响邻里关系，物业可能罚款"
      },
      {
        id: "cc_5",
        name: "下水管道通畅",
        desc: "拆除后下水管道无堵塞，排水顺畅",
        priority: "normal",
        why_core: "",
        inspect_method: "拆除碎渣容易掉入下水管，倒水测试",
        common_problem: "未封堵下水口，瓷砖碎渣掉入导致管道堵塞"
      },
      {
        id: "cc_6",
        name: "楼板无裂缝",
        desc: "拆除施工未造成楼板开裂或损伤",
        priority: "core",
        why_core: "楼板裂缝影响结构安全，严重时危及整栋楼",
        inspect_method: "重点检查拆除区域下方的楼板",
        common_problem: "拆除时重锤砸击导致楼板震裂，楼下天花板出现裂缝"
      },
      {
        id: "cc_7",
        name: "新建墙体垂直平整",
        desc: "砌筑的新隔墙垂直度≤3mm，平整度≤3mm（2米靠尺检测）",
        priority: "core",
        why_core: "墙体歪斜会导致后期贴砖空鼓、柜体安装缝隙大，严重时影响承重",
        inspect_method: "2米靠尺检测墙面垂直度和平整度，阴阳角方正度检测",
        common_problem: "施工方未拉线砌筑，墙体歪斜，后期贴砖需大量找平增加成本"
      },
      {
        id: "cc_8",
        name: "新旧墙交接防裂",
        desc: "新旧墙体交接处已植筋+挂钢丝网，网宽≥150mm",
        priority: "core",
        why_core: "未做防裂处理，交接处3-6个月内必然开裂，影响美观和墙面完整性",
        inspect_method: "检查交接处是否凿毛、植筋（每500mm一根）、挂网宽度≥150mm",
        common_problem: "施工方省事未挂网或植筋，入住后新旧墙交接处出现贯穿性裂缝"
      },
      {
        id: "cc_9",
        name: "门洞过梁加固",
        desc: "新建门洞上方过梁安装牢固，搁置长度≥250mm",
        priority: "core",
        why_core: "过梁搁置不足或缺失，门洞上方墙体下沉压裂，严重时倒塌",
        inspect_method: "检查过梁类型（预制/角钢）、搁置长度、水平度",
        common_problem: "用木方代替过梁或搁置长度不足，后期门洞开裂、门框变形"
      },
      {
        id: "cc_10",
        name: "墙体养护到位",
        desc: "砌墙完成后洒水养护≥3天，水泥干透后再水电开槽",
        priority: "normal",
        why_core: "",
        inspect_method: "确认养护天数，观察墙面颜色（应均匀发白无水渍），敲击声音沉闷",
        common_problem: "未养护直接开槽，墙体强度不足，开槽时墙体开裂或松动"
      }
    ]
  },
  "封窗": {
    icon: "🪟",
    summary: "水电后、防水前必须完成，窗框定位影响贴砖和防水",
    items: [
      {
        id: "fc_01",
        name: "断桥铝型材壁厚≥1.4mm",
        desc: "窗框主型材的壁厚直接决定窗户的强度和使用寿命，国标要求≥1.4mm",
        priority: "core",
        why_core: "壁厚不足的窗户抗风压能力差，高层遇大风可能变形甚至脱落，安全隐患大",
        inspect_method: "用游标卡尺测量窗框非装饰面的可见壁厚（不含粉末涂层）",
        common_problem: "商家用1.0-1.2mm的非标型材冒充1.4mm国标，合同只写'断桥铝'不写具体厚度"
      },
      {
        id: "fc_02",
        name: "中空玻璃规格达标（5+12A+5或以上）",
        desc: "中空玻璃由两层玻璃+中间干燥空气层组成，12A指中间间隔12毫米",
        priority: "core",
        why_core: "单层玻璃或劣质中空玻璃隔音隔热效果差，夏天热冬天冷，且容易结露起雾",
        inspect_method: "查看玻璃边缘标识/标签确认规格，或用卡尺测量玻璃总厚度≥27mm（5+12+5+型材厚度）",
        common_problem: "合同写5+12A+5实际安装5+9A+5甚至单层玻璃，中间层越薄保温隔音越差"
      },
      {
        id: "fc_03",
        name: "窗框水平/垂直度偏差≤2mm",
        desc: "窗框安装必须横平竖直，偏差过大会导致开关不顺畅、密封不严",
        priority: "core",
        why_core: "框体歪斜会导致窗扇受力不均，长期使用五金件磨损加快，严重时无法正常开启关闭",
        inspect_method: "用靠尺或水平仪贴紧窗框测量，水平方向和垂直方向偏差均≤2mm",
        common_problem: "安装师傅凭感觉装，不用水平仪校准，装完发现歪了说'不影响使用'"
      },
      {
        id: "fc_04",
        name: "密封胶条连续无断裂、无脱槽",
        desc: "密封胶条是窗户防风防水隔音的关键部件，必须完整贴合",
        priority: "core",
        why_core: "胶条断裂或脱槽会直接导致漏风漏水噪音，是封窗质量问题的重灾区",
        inspect_method: "沿窗扇四周用手按压检查胶条是否在槽内、是否有断裂/接口处是否对接紧密",
        common_problem: "转角处胶条直接剪断不粘接，或使用回收再生胶条，半年就硬化开裂"
      },
      {
        id: "fc_05",
        name: "排水孔通畅且向外倾斜",
        desc: "窗框下侧必须有排水孔，将渗入的水排出室外，防止积水腐蚀型材",
        priority: "core",
        why_core: "排水孔堵塞或位置不当会导致窗框底部积水，时间长了型材氧化腐烂、水渗入室内墙面",
        inspect_method: "检查窗框下侧有排水孔（内外各一个），用细铁丝疏通确认通畅，观察孔位向外倾斜",
        common_problem: "忘记开排水孔，或开了但被发泡剂/水泥堵死，雨天窗台内侧渗水"
      },
      {
        id: "fc_06",
        name: "五金件（把手/锁扣/铰链）开合顺畅无卡顿",
        desc: "五金件承担窗户日常开合的所有机械动作，质量直接影响使用寿命",
        priority: "important",
        why_core: "劣质五金件1-2年就松动卡顿，严重的导致窗扇脱落风险",
        inspect_method: "反复开关窗扇10次以上，感受阻力均匀、无异响；锁闭后晃动窗扇检查间隙均匀",
        common_problem: "用国产杂牌五金冒充进口品牌（如诺托ROTO/丝吉利娅），实际成本差3-5倍"
      },
      {
        id: "fc_07",
        name: "玻璃无划痕/水波纹/自爆裂纹",
        desc: "钢化玻璃在生产运输安装过程中可能出现表面损伤或自爆现象",
        priority: "important",
        why_core: "有缺陷的玻璃不仅影响美观，自爆玻璃更是安全隐患，高空坠物伤人风险极高",
        inspect_method: "侧光观察玻璃表面（反光角度），逐块检查有无明显划痕、波纹变形、炸裂痕迹或边角崩口",
        common_problem: "安装过程中磕碰产生划痕，商家说'不影响使用'拒绝更换"
      },
      {
        id: "fc_08",
        name: "窗外侧防水打胶饱满连续",
        desc: "窗框与墙体之间的缝隙需要打密封胶防水，这是防止雨水渗入的关键防线",
        priority: "important",
        why_core: "打胶不到位是封窗漏水最常见的原因，雨水从缝隙渗入室内损坏墙面地板",
        inspect_method: "检查窗外侧窗框四周的密封胶：胶缝宽度均匀（约5-8mm）、胶面平整无气泡/断点、与窗框和墙面都粘牢",
        common_problem: "用便宜酸性胶代替中性耐候胶，半年就变硬开裂；或者偷工减料只打薄薄一层"
      },
      {
        id: "fc_09",
        name: "安全护栏/儿童限位器安装到位",
        desc: "落地窗/低窗台必须安装防护措施，防止坠落事故",
        priority: "core",
        why_core: "没有防护的低窗台对儿童和老人是致命隐患，多地装修规范强制要求",
        inspect_method: "检查窗台高度<90cm的是否安装了固定护栏或限位器（限制开启宽度≤10cm），确认牢固不可轻易拆卸",
        common_problem: "商家说'你自己后期加'，但后期加装破坏窗框结构且不美观"
      },
      {
        id: "fc_10",
        name: "隔音效果初步验证（关窗后噪音明显降低）",
        desc: "封窗的核心价值之一就是隔音，尤其是临街/高架/地铁房",
        priority: "optional",
        why_core: "花大价钱做断桥铝封窗如果隔音没改善等于白装",
        inspect_method: "在有环境噪音的情况下（车流/施工等），分别记录开窗和关窗后的主观感受对比；有条件可用手机分贝App粗测",
        common_problem: "用了普通浮法玻璃而非夹胶中空玻璃，隔音效果远低于预期"
      }
    ]
  },

  "水电": {
    icon: "💡",
    summary: "隐蔽工程，后期无法补救",
    items: [
      {
        id: "sd_01",
        name: "冷热水管间距≥15cm",
        desc: "冷热水管之间要保持至少15厘米距离，防止热水把冷水管也烤热",
        priority: "core",
        why_core: "间距不够会导致冷水变温，能耗浪费，且后期无法补救",
        inspect_method: "用尺量冷热水管间距≥15cm",
        common_problem: "施工时两根管紧贴走，验收时才发现间距不够",
        reference_images: ['sd_01_1.jpg', 'sd_01_2.jpg']
      },
      {
        id: "sd_02",
        name: "打压测试0.8MPa持压30分钟",
        desc: "用专用机器往管内加压，检测有没有漏水点",
        priority: "core",
        why_core: "不打压漏水无保障，入住后渗漏损失巨大，且水管属于隐蔽工程后期无法补救",
        inspect_method: "打压0.8-1.0MPa，保压30分钟压降≤0.05MPa",
        common_problem: "装修公司把打压单独拆出来加价，前期报价故意不含，后期说'打压要另收费'",
        reference_images: ['sd_02_1.jpg', 'sd_02_2.jpg']
      },
      {
        id: "sd_05",
        name: "下水管存水弯",
        desc: "下水管必须安装存水弯，利用水封阻止下水道臭气返上来",
        priority: "core",
        why_core: "无存水弯会导致下水道臭气、虫子直通室内，严重影响居住健康且后期改造需砸墙",
        inspect_method: "检查每个下水管是否有存水弯，水封深度≥50mm",
        common_problem: "施工时省掉存水弯或用直管连接，入住后卫生间持续返臭",
        reference_images: ['sd_05_1.jpg', 'sd_05_2.jpg']
      },
      {
        id: "sd_06",
        name: "强弱电间距≥30cm",
        desc: "强电和弱电线管平行走时保持30cm距离，减少干扰",
        priority: "core",
        why_core: "间距不够导致网络信号受干扰，强弱电交叉干扰后期无法修复，只能重新走线",
        inspect_method: "用尺量强弱电平行间距≥30cm，交叉处90°垂直",
        common_problem: "工人常图省事紧贴走线，后期网络信号差才发现是强弱电干扰",
        reference_images: ['sd_06_1.jpg', 'sd_06_2.jpg']
      },
      {
        id: "sd_10",
        name: "漏电保护器安装",
        desc: "配电箱内每条回路都要安装漏电保护器，漏电时自动跳闸断电",
        priority: "core",
        why_core: "无漏电保护器则漏电不跳闸，有触电致命风险，属于国家安全规范强制项",
        inspect_method: "按漏保测试按钮，应立即跳闸；检查每条回路是否都有漏保",
        common_problem: "报价只写'配电箱'不注明漏保数量，施工时部分回路不装漏保",
        reference_images: ['sd_10_1.jpg', 'sd_10_2.jpg']
      },
      {
        id: "sd_11",
        name: "接地线连接",
        desc: "所有插座和用电设备必须有接地线连接到接地端子，漏电时电流通过地线导入大地",
        priority: "core",
        why_core: "无接地线则漏电时电流无法导入大地，触电风险极高，属于安全规范强制项",
        inspect_method: "用插座检测仪检查接地是否有效，地线电阻≤4Ω",
        common_problem: "施工时地线不接或虚接，插座检测仪显示接地异常",
        reference_images: ['sd_11_1.jpg', 'sd_11_2.jpg']
      },
      {
        id: "sd_13",
        name: "等电位连接",
        desc: "卫生间金属管道等全部用电线连到接地端子上，防触电",
        priority: "core",
        why_core: "卫生间潮湿环境漏电无保护路径，触电风险极大，属于国家安全规范强制项",
        inspect_method: "卫生间等电位端子箱是否与金属管道、钢筋连接",
        common_problem: "绝大多数报价不含等电位，90%业主不知道有这个要求，属于国家安全规范强制项",
        reference_images: ['sd_13_1.jpg', 'sd_13_2.jpg']
      },
      {
        id: "sd_03",
        name: "水管走顶布局",
        desc: "水管沿天花板走，万一漏水在吊顶里能看到，不用砸地",
        priority: "important",
        why_core: "",
        inspect_method: "水管沿天花板走，吊顶内可检修",
        common_problem: "报价默认水管走地，走顶比走地多用30-50%材料，施工时问你要不要走顶要加钱",
        reference_images: []
      },
      {
        id: "sd_04",
        name: "线管转弯45°弯头",
        desc: "不能用90°直角弯，要用两个45°弯头拼接成弧形",
        priority: "important",
        why_core: "",
        inspect_method: "转弯用两个45°弯头代替90°直角弯",
        common_problem: "报价按米计不说明弯头工艺，施工全用直角弯省事，后期换线穿不过去",
        reference_images: []
      },
      {
        id: "sd_07",
        name: "线管固定卡子间距60-80cm",
        desc: "把电线管用塑料卡子固定在墙面/地面上，每隔60-80cm一个",
        priority: "important",
        why_core: "",
        inspect_method: "线管每隔60-80cm一个固定卡",
        common_problem: "报价含线管不含卡子，卡子按个另算，一个小配件也要加钱",
        reference_images: []
      },
      {
        id: "sd_09",
        name: "开关插座定位确认",
        desc: "水电开工前，和工人一起逐个确认每个开关插座装在哪里",
        priority: "important",
        why_core: "",
        inspect_method: "水电交底时逐个确认位置和数量",
        common_problem: "报价按点位数计但不包含定位设计，施工时随便装，装完发现位置不对加移位费",
        reference_images: []
      },
      {
        id: "sd_12",
        name: "电路分组回路",
        desc: "全屋电路分成多条独立线路，一条跳闸不影响其他",
        priority: "important",
        why_core: "",
        inspect_method: "冰箱/空调/厨房/照明/插座各独立回路",
        common_problem: "报价只写'电路改造'不注明回路数，施工时全屋只走2-3路，跳闸频繁才说要加回路",
        reference_images: []
      },
      {
        id: "sd_08",
        name: "下水管隔音棉",
        desc: "下水立管用隔音棉包裹，楼上冲水听不到",
        priority: "optional",
        why_core: "",
        inspect_method: "下水管包裹隔音棉+外层封板",
        common_problem: "报价写'包管道'但只包了水泥板不包隔音棉，隔音棉要另加",
        reference_images: []
      },
      {
        id: "sd_14",
        name: "热水管保温处理",
        desc: "在热水管外面包一层保温棉，减少热量散失",
        priority: "optional",
        why_core: "",
        inspect_method: "热水管包裹保温棉",
        common_problem: "报价不含保温棉，施工时不包，入住后发现热水出水慢",
        reference_images: ['sd_14_1.jpg', 'sd_14_2.jpg']
      },
      {
        id: "sd_15",
        name: "智能马桶预留插座",
        desc: "在马桶旁边提前留一个插座，方便以后装智能马桶盖",
        priority: "optional",
        why_core: "",
        inspect_method: "马桶旁预留五孔插座",
        common_problem: "传统报价不含智能设备预留，入住后想装智能马桶发现没插座要砸墙",
        reference_images: []
      },
      {
        id: "sd_16",
        name: "内嵌家电水电点位核对",
        desc: "对照内嵌家电选型清单（冰箱/洗碗机/烤箱/蒸箱/洗衣机/烘干机/净水器/垃圾处理器等），逐一核对现场预留的电源、上下水、排水、排气孔位置和规格是否与家电型号匹配",
        priority: "important",
        why_core: "",
        inspect_method: "对照家电清单逐项核对：①电源（回路/插座规格/位置）②上下水（进水角阀/排水管）③排气孔（烘干机/蒸箱）④散热口（冰箱散热侧避开）",
        common_problem: "报价按常规点位施工，未与内嵌家电型号对接，结果洗碗机没留电源、蒸箱没接净水管、内嵌冰箱插座位置挡住散热口，橱柜装完后无法补救",
        reference_images: []
      },
      {
        id: "sd_17",
        name: "厨下家电电源预留",
        desc: "洗碗机/净水器/垃圾处理器等厨下家电需在水槽下方或相邻柜内预留三孔带开关插座，位置避开下水管便于检修",
        priority: "important",
        why_core: "",
        inspect_method: "厨下预留三孔带开关插座，位置避开下水管，可用插座检测仪通电测试",
        common_problem: "厨房电路只按常规预留台面插座，厨下没电源，入住后想加净水器/垃圾处理器要明线拉电丑且不安全",
        reference_images: []
      },
      {
        id: "sd_18",
        name: "内嵌家电专用回路",
        desc: "大功率内嵌家电（烤箱/蒸箱/即热热水器/中央空调）需16A专用回路，4平方国标铜线，独立漏保",
        priority: "important",
        why_core: "",
        inspect_method: "配电箱核对回路标识，烤箱/蒸箱为独立16A回路，线径4平方，漏保测试按钮有效",
        common_problem: "全屋插座共用回路，烤箱一开就跳闸，后期要重新走线砸墙",
        reference_images: []
      }
    ]
  },
  "防水": {
    icon: "🚿",
    summary: "漏了就得砸砖重来",
    items: [
      {
        id: "fs_01",
        name: "闭水试验48h无渗漏",
        desc: "防水刷完后放满3-5cm深的水，等48小时后去楼下看有没有渗水",
        priority: "core",
        why_core: "不做闭水试验等于没做防水，漏水到楼下赔偿+返工，防水属于隐蔽工程后期无法补救",
        inspect_method: "蓄水48h后检查楼下是否有渗漏",
        common_problem: "报价写'防水施工'不含闭水试验，做完防水说不做闭水也行，或者只做24小时蒙混过关",
        reference_images: ['fs_01_1.jpg', 'fs_01_2.jpg']
      },
      {
        id: "fs_02",
        name: "蓄水深度≥3cm",
        desc: "闭水试验时蓄水深度至少3厘米，水太浅测不出渗漏",
        priority: "core",
        why_core: "蓄水深度不够无法有效检测渗漏，等于白做闭水试验，漏水隐患无法发现",
        inspect_method: "用尺量蓄水深度≥3cm，标记水位线观察是否下降",
        common_problem: "施工时只放薄薄一层水，水位下降看不出来，渗漏检测无效",
        reference_images: ['fs_02_1.jpg', 'fs_02_2.jpg']
      },
      {
        id: "fs_03",
        name: "卫生间墙面上翻≥30cm",
        desc: "防水不只是刷地面，墙面也要刷上去至少30厘米高，防止墙面渗水",
        priority: "core",
        why_core: "墙面防水高度不够会导致水从墙面渗透，发霉脱皮殃及隔壁房间，后期需砸砖重做",
        inspect_method: "通用区墙面防水≥30cm，量尺确认",
        common_problem: "报价只写'防水'不标注墙面高度，施工时墙面只刷20cm",
        reference_images: ['fs_03_1.jpg', 'fs_03_2.jpg']
      },
      {
        id: "fs_04",
        name: "淋浴区防水≥1.8m",
        desc: "淋浴区墙面防水要刷到1.8米高，花洒喷水范围内都要覆盖",
        priority: "core",
        why_core: "淋浴区长期受水浸泡，防水高度不够会导致墙面渗水发霉，殃及隔壁房间且后期无法补救",
        inspect_method: "淋浴区墙面防水≥1.8m，量尺确认",
        common_problem: "报价不标注淋浴区防水高度，施工时墙面只刷30cm，远不够1.8米",
        reference_images: ['fs_04_1.jpg', 'fs_04_2.jpg']
      },
      {
        id: "fs_05",
        name: "防水层涂刷均匀无漏刷",
        desc: "防水涂料要刷两遍，第二遍和第一遍方向垂直（十字交叉法），确保无漏刷缝隙",
        priority: "core",
        why_core: "涂刷不均匀或漏刷会形成渗水通道，整体防水性能失效，后期需砸砖重做",
        inspect_method: "两遍涂刷方向垂直（十字交叉法），目视无漏刷、无起泡、无露底",
        common_problem: "报价不标注涂刷遍数，施工时一遍就完事，验收也看不出来",
        reference_images: ['fs_05_1.jpg', 'fs_05_2.jpg']
      },
      {
        id: "fs_06",
        name: "地漏防水处理",
        desc: "地漏周围要额外刷防水涂料加强，因为地漏是地面最低点",
        priority: "important",
        why_core: "",
        inspect_method: "地漏周边防水涂料加强，坡度向地漏",
        common_problem: "报价不含地漏处加强处理，地漏是渗水高发区却没额外加强",
        reference_images: []
      },
      {
        id: "fs_07",
        name: "门槛石防水处理",
        desc: "门槛石下面和两侧也要刷防水，不然水会从门框底部渗出去",
        priority: "important",
        why_core: "",
        inspect_method: "门槛石下方及两侧做防水层",
        common_problem: "报价只写地面墙面防水，门槛石防水单独漏掉，水从门框底下渗出去才发现",
        reference_images: ['fs_07_1.jpg', 'fs_07_2.jpg']
      },
      {
        id: "fs_08",
        name: "管根防水加强",
        desc: "下水管穿过楼板的根部最易漏水，要多加一层防水涂料+玻纤布加强",
        priority: "important",
        why_core: "",
        inspect_method: "管道根部用防水涂料加玻纤布做附加层",
        common_problem: "报价只写整体防水不含管根加强，最易漏水的地方反而没加强，后期渗水再修要砸砖",
        reference_images: ['fs_08_1.jpg', 'fs_08_2.jpg']
      },
      {
        id: "fs_09",
        name: "门口外翻防水",
        desc: "门槛外面的地面也要往外刷30cm防水，防止水绕过门槛渗出去",
        priority: "optional",
        why_core: "",
        inspect_method: "门槛外侧地面做30cm外翻防水",
        common_problem: "只刷了卫生间里面，门槛外面没刷，水从侧面绕出去",
        reference_images: []
      },
      {
        id: "fs_10",
        name: "新旧墙交接处防水加强",
        desc: "新砌的墙和老墙连接的地方容易开裂，要挂网+多刷一遍防水加强",
        priority: "optional",
        why_core: "",
        inspect_method: "交接处挂网+防水涂料加强",
        common_problem: "新旧墙交接处不挂网不加强防水，后期开裂渗水再修要砸砖",
        reference_images: []
      }
    ]
  },
  "瓦工": {
    icon: "🧱",
    summary: "贴砖空鼓，入住就开裂",
    items: [
      {
        id: "wg_01",
        name: "墙砖空鼓率≤5%",
        desc: "用空鼓锤敲击墙砖，空鼓面积不超过5%，整块空鼓必须返工",
        priority: "core",
        why_core: "墙砖空鼓后期会脱落，砸伤人身风险大，且空鼓面积只会越来越大无法自愈",
        inspect_method: "用空鼓锤逐块敲击，空鼓声与实贴声明显不同，空鼓率≤5%",
        common_problem: "工人贴砖时砂浆不满铺，四角抹灰中间空，验收时敲击才发现大面积空鼓",
        reference_images: ['wg_01_1.jpg', 'wg_01_2.jpg']
      },
      {
        id: "wg_02",
        name: "地砖空鼓率≤3%",
        desc: "用空鼓锤敲击地砖，空鼓面积不超过3%，地砖空鼓标准比墙砖更严",
        priority: "core",
        why_core: "地砖空鼓踩踏会开裂翘起，维修需砸砖重铺代价大，且影响地面整体平整",
        inspect_method: "用空鼓锤逐块敲击，空鼓率≤3%，单块空鼓面积≤15%",
        common_problem: "地砖空鼓验收标准比墙砖更严，工人常以'墙砖标准'糊弄，地砖空鼓隐患更大",
        reference_images: ['wg_02_1.jpg', 'wg_02_2.jpg']
      },
      {
        id: "wg_03",
        name: "地漏处排水顺畅",
        desc: "卫生间地面要往地漏方向微微倾斜，水能自然排走不积水",
        priority: "core",
        why_core: "排水不畅导致卫生间长期积水，滋生细菌发臭，且渗漏风险大增",
        inspect_method: "倒水测试，水流向地漏不积水，排水速度正常",
        common_problem: "报价不注明坡度工艺，贴完砖地面不积水才说不含找坡，返工要砸砖",
        reference_images: ['wg_03_1.jpg', 'wg_03_2.jpg']
      },
      {
        id: "wg_04",
        name: "地漏位于最低点",
        desc: "地漏必须安装在卫生间地面的最低点，确保所有水都能流向地漏",
        priority: "core",
        why_core: "地漏不在最低点会导致局部积水无法排出，长期积水渗漏且滋生细菌",
        inspect_method: "泼水测试，水应自然流向地漏，地面无积水点",
        common_problem: "地漏位置偏移或地面坡度不对，导致地漏旁仍有积水区",
        reference_images: ['wg_04_1.jpg', 'wg_04_2.jpg']
      },
      {
        id: "wg_05",
        name: "墙压地工艺",
        desc: "先贴地砖再贴墙砖，最底排墙砖压在地砖上面，缝隙朝下不积水",
        priority: "core",
        why_core: "地压墙工艺缝隙朝上易积水渗水，墙压地缝隙朝下防渗且美观，返工需全部重贴",
        inspect_method: "最底排墙砖压住地砖，缝隙朝下",
        common_problem: "报价不说明铺贴工艺，默认地压墙（省事但缝隙朝上积水），做墙压地要加钱",
        reference_images: []
      },
      {
        id: "wg_07",
        name: "阳角碰角处理",
        desc: "墙面凸出来的角，两块砖各切45°拼在一起，形成整齐尖角",
        priority: "core",
        why_core: "阳角不处理易崩边伤人，且碰角工艺需在贴砖时一次成型，后期无法补做",
        inspect_method: "阳角做45°碰角或使用阳角条，拼缝均匀无崩边",
        common_problem: "报价不含碰角工艺，直接用阳角条收口，说碰角要另加钱",
        reference_images: []
      },
      {
        id: "wg_06",
        name: "地面找平≤3mm",
        desc: "用水泥砂浆把地面填平，让高低差不超过3mm",
        priority: "important",
        why_core: "",
        inspect_method: "2m靠尺检查平整度≤3mm",
        common_problem: "报价不含找平，瓦工做完地面不平才发现，铺地板前再找平要另加钱",
        reference_images: []
      },
      {
        id: "wg_08",
        name: "瓷砖对缝",
        desc: "墙砖和地砖的缝隙要对齐在一条线上，视觉更整齐",
        priority: "important",
        why_core: "",
        inspect_method: "墙地砖缝隙对齐，整体美观",
        common_problem: "报价不提对缝要求，贴完砖缝不对齐才说对缝要加排版费",
        reference_images: []
      },
      {
        id: "wg_11",
        name: "瓷砖泡水(瓷片)",
        desc: "陶质瓷砖贴之前要泡水2小时以上，不然贴上后会空鼓脱落",
        priority: "important",
        why_core: "",
        inspect_method: "瓷片浸泡至不冒气泡（≥2小时）",
        common_problem: "陶质砖（瓷片）铺贴前需泡水，工人常省略此步骤",
        reference_images: []
      },
      {
        id: "wg_12",
        name: "过门石安装",
        desc: "各房间门口的门槛石，过渡不同房间地面高度差",
        priority: "important",
        why_core: "",
        inspect_method: "过门石与地面齐平或略高，两侧密封",
        common_problem: "报价不含过门石，贴完砖才说要装门槛石另加钱，材料费+安装费双加",
        reference_images: []
      },
      {
        id: "wg_09",
        name: "墙地砖排版",
        desc: "贴砖前先排好每块砖的位置，小条砖安排在不显眼的角落",
        priority: "optional",
        why_core: "",
        inspect_method: "非整砖排在阴角/不显眼处",
        common_problem: "报价不含排版设计，工人贴到哪算哪，小条砖全露在明面上很难看",
        reference_images: []
      },
      {
        id: "wg_10",
        name: "腰线/踢脚线",
        desc: "腰线是墙中间一圈装饰条，踢脚线是墙最底部收口条",
        priority: "optional",
        why_core: "",
        inspect_method: "踢脚线与墙面贴合，腰线位置统一",
        common_problem: "报价不含腰线踢脚线，或者只含材料不含安装，后期加一条线按米另算",
        reference_images: []
      }
    ]
  },
  "木工": {
    icon: "🪚",
    summary: "吊顶开裂，柜子尺寸错",
    items: [
      {
        id: "mg_01",
        name: "石膏板V型缝处理",
        desc: "吊顶石膏板拼接处，要先把接缝处切成V型槽，再填满嵌缝膏",
        priority: "core",
        why_core: "不开V型缝则填缝不实，3-6个月必裂，且裂缝无法根治只能反复修补",
        inspect_method: "石膏板拼缝处切V型槽，填缝剂填满",
        common_problem: "报价含吊顶不含V型缝工艺，直接拼接不切槽，后期接缝必裂",
        reference_images: ['mg_01_1.jpg', 'mg_01_2.jpg']
      },
      {
        id: "mg_02",
        name: "吊顶转角7字板整板过渡",
        desc: "吊顶转角处要用一整块切成7字型的石膏板覆盖，因为转角拼缝100%会裂",
        priority: "core",
        why_core: "转角处拼接缝1年内必裂，无法根治，7字板整板过渡是唯一有效方案",
        inspect_method: "转角处不拼接，用整块7字型石膏板",
        common_problem: "转角处用两块板拼接省材料费，拼缝100%会裂，修了还裂",
        reference_images: ['mg_02_1.jpg', 'mg_02_2.jpg']
      },
      {
        id: "mg_04",
        name: "吊顶牢固无松动",
        desc: "吊顶安装必须牢固，用手推无松动晃动，吊杆和龙骨连接可靠",
        priority: "core",
        why_core: "吊顶不牢固有脱落风险，危及人身安全，且震动会导致石膏板接缝开裂",
        inspect_method: "用手推吊顶无松动，吊杆间距≤1.2m，龙骨连接牢固",
        common_problem: "吊杆间距过大或龙骨连接不牢，吊顶有晃动感，长期使用下坠开裂",
        reference_images: ['mg_04_1.jpg', 'mg_04_2.jpg']
      },
      {
        id: "mg_05",
        name: "龙骨间距≤40cm",
        desc: "吊顶龙骨间距不超过40厘米，间距过大石膏板会下坠变形",
        priority: "core",
        why_core: "龙骨间距过大石膏板受力不足会下坠开裂，且属于隐蔽工程封板后无法调整",
        inspect_method: "用尺量龙骨间距≤40cm，主龙骨间距≤1.2m",
        common_problem: "工人为省材料加大龙骨间距，封板后看不出来，半年后石膏板下坠开裂",
        reference_images: []
      },
      {
        id: "mg_09",
        name: "预留检修口",
        desc: "吊顶内藏有水管、线路或空调内机，关键位置要留可打开的检修口",
        priority: "core",
        why_core: "无检修口则顶部管线维修需拆吊顶，维修成本极高且破坏装修",
        inspect_method: "关键位置预留检修口，尺寸≥400×400mm，位置便于检修",
        common_problem: "报价不含检修口，入住后吊顶里水管漏水或线路故障要拆吊顶修",
        reference_images: []
      },
      {
        id: "mg_03",
        name: "柜体背板厚度≥9mm",
        desc: "定制柜子后面那块板至少9mm厚，5mm的薄板容易变形",
        priority: "important",
        why_core: "",
        inspect_method: "背板≥9mm，敲击无空鼓",
        common_problem: "报价常不标注背板厚度，默认5mm薄板",
        reference_images: []
      },
      {
        id: "mg_06",
        name: "窗帘盒",
        desc: "窗帘轨道外面做一个长条形木盒子包起来，把轨道藏住",
        priority: "important",
        why_core: "",
        inspect_method: "窗帘盒宽度≥15cm（电动≥20cm）",
        common_problem: "报价不含窗帘盒，吊顶做完才说要做窗帘盒另加钱",
        reference_images: []
      },
      {
        id: "mg_07",
        name: "石膏板错缝拼接",
        desc: "相邻两排石膏板的拼接缝要错开至少30cm，不能对齐成一条直线",
        priority: "important",
        why_core: "",
        inspect_method: "相邻两排石膏板拼缝错开≥300mm",
        common_problem: "工人图省事拼缝对齐成一条直线，通缝开裂从这头裂到那头",
        reference_images: []
      },
      {
        id: "mg_08",
        name: "吊顶标高确认",
        desc: "吊顶做多低要提前确认，有中央空调至少要留2.6米层高",
        priority: "optional",
        why_core: "",
        inspect_method: "梁下吊顶标高≥2.4m，中央空调内机≥2.6m",
        common_problem: "报价不标注标高，实际做低了才说加钱",
        reference_images: []
      },
      {
        id: "mg_10",
        name: "柜体封边工艺",
        desc: "柜子板材边缘要贴封边带，PUR胶封边比EVA胶更牢固不脱胶",
        priority: "optional",
        why_core: "",
        inspect_method: "封边无溢胶、无缝隙，PUR工艺优先",
        common_problem: "报价不标注封边胶类型，默认用EVA胶（便宜易脱胶），升级PUR要加钱",
        reference_images: []
      }
    ]
  },
  "油漆": {
    icon: "🎨",
    summary: "墙面开裂起皮，返工代价大",
    items: [
      {
        id: "yq_10",
        name: "刷墙固（界面剂）",
        desc: "刮腻子前在墙面滚涂墙固/界面剂，增强腻子与墙面的粘结力",
        priority: "core",
        why_core: "不刷墙固，腻子与墙面无粘结力，入住后整片脱落，铲掉重做费用上万",
        inspect_method: "刮腻子前检查墙面是否已滚涂墙固，墙固干后墙面有微涩感",
        common_problem: "报价不含墙固，工人说'墙面不用刷'，实际省一道工序省材料",
        reference_images: []
      },
      {
        id: "yq_01",
        name: "墙面网格布满铺",
        desc: "在墙面容易开裂的地方贴一层纤维网格布，防止墙面开裂",
        priority: "core",
        why_core: "不贴网格布墙面3-6个月开裂，开裂后只能铲掉重做，代价极大",
        inspect_method: "新旧墙交接处、开槽处满贴网格布",
        common_problem: "报价不含网格布，只含基础批腻子",
        reference_images: ['yq_01_1.jpg', 'yq_01_2.jpg']
      },
      {
        id: "yq_02",
        name: "阴阳角条安装顺直",
        desc: "阴角阳角处嵌PVC或铝合金直条，保证角线笔直",
        priority: "core",
        why_core: "不装角条靠手工做角无法保证笔直，角歪斜影响美观且家具靠不拢墙",
        inspect_method: "阴阳角安装PVC/铝合金角条，角线笔直",
        common_problem: "报价不含角条，靠手工做角",
        reference_images: ['yq_02_1.jpg', 'yq_02_2.jpg']
      },
      {
        id: "yq_05",
        name: "底漆1遍+面漆2遍",
        desc: "先刷一遍底漆封闭墙面，再刷两遍面漆，每遍要干透再刷下一遍",
        priority: "core",
        why_core: "少刷一遍短期看不出，后期掉粉褪色，底漆封闭不好墙面返碱发花需重刷",
        inspect_method: "1遍底漆+2遍面漆，每遍干透再刷",
        common_problem: "报价写'刷漆'不标注遍数，施工只刷一遍底一遍面，少刷一遍业主看不出来",
        reference_images: ['yq_05_1.jpg', 'yq_05_2.jpg']
      },
      {
        id: "yq_08",
        name: "墙面无开裂",
        desc: "墙面完工后应无任何裂缝，裂缝说明基层处理不到位",
        priority: "core",
        why_core: "墙面开裂说明基层处理有缺陷，裂缝只会扩大不会自愈，最终导致墙皮脱落",
        inspect_method: "强光手电侧照墙面，检查有无裂缝",
        common_problem: "验收时未仔细检查，入住后裂缝逐渐扩大，从细纹变成明显裂缝",
        reference_images: ['yq_08_1.jpg', 'yq_08_2.jpg']
      },
      {
        id: "yq_09",
        name: "墙面无起皮脱落",
        desc: "墙面面漆应与基层粘结牢固，无起皮、脱落、粉化现象",
        priority: "core",
        why_core: "起皮脱落说明基层处理或涂刷工艺有严重问题，会持续扩大需铲掉重做",
        inspect_method: "用手摸墙面不掉粉，胶带粘贴撕下不掉皮",
        common_problem: "腻子未干透就刷漆或底漆未做，导致面漆附着力差，入住后大面积起皮",
        reference_images: ['yq_09_1.jpg', 'yq_09_2.jpg']
      },
      {
        id: "yq_03",
        name: "腻子刮涂2-3遍",
        desc: "腻子要刮2-3遍，每遍干透再刮下一遍",
        priority: "important",
        why_core: "",
        inspect_method: "批刮2-3遍腻子，每遍干透打磨",
        common_problem: "报价不标注腻子遍数，2遍就完事，2遍冒充3遍业主也看不出来",
        reference_images: []
      },
      {
        id: "yq_04",
        name: "墙面找平≤3mm",
        desc: "刮腻子不只是让墙变白，还要把墙面刮平，缝隙超过3mm就是没找平",
        priority: "important",
        why_core: "",
        inspect_method: "2m靠尺检查≤3mm（顺平）/≤1mm（垂平）",
        common_problem: "报价含刮腻子但不区分找平精度",
        reference_images: []
      },
      {
        id: "yq_06",
        name: "石膏板钉眼防锈处理",
        desc: "自攻螺丝头会生锈，要在每个钉眼上点防锈漆",
        priority: "important",
        why_core: "",
        inspect_method: "每个钉眼涂防锈漆",
        common_problem: "报价不含钉眼防锈，省掉这步看不出来，半年后黄点一个个渗出来",
        reference_images: []
      },
      {
        id: "yq_07",
        name: "墙固/地固",
        desc: "刮腻子前刷墙固让腻子粘更牢，铺地板前刷地固防止地面起沙",
        priority: "optional",
        why_core: "",
        inspect_method: "刮腻子前刷墙固，铺地板前刷地固",
        common_problem: "报价不含界面剂",
        reference_images: []
      },
      {
        id: "yq_10",
        name: "色差验收",
        desc: "同一面墙要用同一批次的漆，刷完后在自然光下检查色差",
        priority: "optional",
        why_core: "",
        inspect_method: "同一面墙用同一批次乳胶漆，自然光下比对",
        common_problem: "不同批次乳胶漆混用导致同一面墙有色差，验收时才发现",
        reference_images: []
      }
    ]
  },
  "橱柜安装": {
    icon: "🗄️",
    summary: "橱柜安装验收，关注尺寸和功能",
    items: [
      {
        id: "cg_01",
        name: "成品保护到位",
        desc: "在已装好的东西上贴保护膜，防止后续施工刮花碰坏",
        priority: "core",
        why_core: "不保护必刮花，修复成本远超保护费用，且部分损伤无法修复只能更换",
        inspect_method: "门槛、窗户、瓷砖、已装五金全包保护膜",
        common_problem: "报价常不含保护材料，或只保护部分区域",
        reference_images: ['az_01_1.jpg', 'az_01_2.jpg']
      },
      {
        id: "cg_02",
        name: "打胶收口",
        desc: "台面与墙面、台面与橱柜接缝处打防霉硅胶密封",
        priority: "important",
        why_core: "不打胶接缝处会渗水发霉，橱柜受潮变形",
        inspect_method: "台面与墙面、台面与橱柜接缝处打防霉胶，胶线均匀无断点",
        common_problem: "报价常不含打胶，或只打部分位置",
        reference_images: []
      },
      {
        id: "cg_03",
        name: "五金件调试正常",
        desc: "门铰链、抽屉滑轨装好后要调节到开关顺畅",
        priority: "core",
        why_core: "五金未调试则门板歪斜关不严，影响日常使用体验且加速五金磨损",
        inspect_method: "所有门/抽屉开关顺畅，铰链无异响，阻尼正常",
        common_problem: "报价只含安装不含调试，装上门铰链不调松紧，门关不严才说调试另算",
        reference_images: ['az_03_1.jpg', 'az_03_2.jpg']
      }
    ]
  },

  "木门安装": {
    icon: "🚪",
    summary: "木门安装验收，关注开合和密封",
    items: [
      {
        id: "men_01",
        name: "门扇开合顺畅",
        desc: "门扇安装后开关顺畅，无卡顿、无异响，锁具灵敏",
        priority: "core",
        why_core: "门开合不顺影响日常使用，铰链不调会加速磨损导致门扇下沉",
        inspect_method: "反复开关门扇，检查是否顺畅无卡顿，锁舌弹出回弹灵敏",
        common_problem: "安装后不调试铰链，门关不严或开关费力，说调试另算",
        reference_images: []
      },
      {
        id: "men_02",
        name: "门套密封胶",
        desc: "门套与墙面之间打防霉密封胶，防止缝隙渗水发霉",
        priority: "important",
        why_core: "门套不打胶，缝隙处容易积灰渗水，导致门套受潮发霉变形",
        inspect_method: "门套与墙面四周打密封胶，胶线均匀无断点",
        common_problem: "安装门套不打密封胶，入住后缝隙渗水发霉发臭",
        reference_images: []
      }
    ]
  },

  "地板安装": {
    icon: "🪵",
    summary: "地板安装验收，关注平整和收口",
    items: [
      {
        id: "db_01",
        name: "地板铺设平整",
        desc: "地板铺设后表面平整无起伏，行走无响声",
        priority: "core",
        why_core: "地板不平会导致行走异响，严重时地板翘起需拆除重铺",
        inspect_method: "赤脚行走全屋，检查有无明显起伏和咯吱声，靠尺检测平整度",
        common_problem: "地面找平不到位直接铺地板，入住后走路咯吱响",
        reference_images: []
      },
      {
        id: "db_02",
        name: "踢脚线收口",
        desc: "踢脚线安装牢固、拼接严密，与墙面无缝隙",
        priority: "important",
        why_core: "踢脚线缝隙大会积灰、拖地时渗水到墙根，导致墙面受潮",
        inspect_method: "检查踢脚线是否牢固、拼接处是否严密、与墙面无缝隙",
        common_problem: "报价不含踢脚线或只含材料不含安装，后期按米另算",
        reference_images: []
      }
    ]
  },

  "开关插座安装": {
    icon: "🔌",
    summary: "开关插座安装验收，关注安全和端正",
    items: [
      {
        id: "kg_01",
        name: "电路通电正常",
        desc: "所有开关插座安装后逐个测试通电正常，回路标识清晰",
        priority: "core",
        why_core: "电路不通或接线错误有触电和火灾风险，属于安全底线必须逐项验收",
        inspect_method: "逐个测试开关插座通电，用插座检测仪检查接线正确，配电箱回路标识清晰",
        common_problem: "安装后不逐个测试，入住后发现部分插座不通电或接线错误",
        reference_images: ['az_06_1.jpg', 'az_06_2.jpg']
      },
      {
        id: "kg_02",
        name: "面板安装端正",
        desc: "开关插座面板装上去要端正不歪，接线要牢固",
        priority: "important",
        why_core: "面板歪斜不仅影响美观，螺丝松动还容易进灰导致接触不良",
        inspect_method: "面板端正无歪斜，功能正常，螺丝拧紧无松动",
        common_problem: "面板装歪、螺丝没拧紧、面板和墙之间有缝隙，看着难受还容易进灰",
        reference_images: []
      }
    ]
  },

  "灯具安装": {
    icon: "💡",
    summary: "灯具安装验收，关注牢固和功能",
    items: [
      {
        id: "dj_01",
        name: "灯具安装牢固",
        desc: "所有灯具安装牢固，吊灯必须有膨胀螺栓固定，开关控制正确",
        priority: "core",
        why_core: "灯具安装不牢有坠落风险，特别是吊灯，属于安全隐患必须验收",
        inspect_method: "轻推灯具检查是否牢固，开关对应关系正确，亮度正常无闪烁",
        common_problem: "吊灯只用木螺丝固定在石膏板上，时间久了有坠落风险",
        reference_images: []
      }
    ]
  },

  "卫浴安装": {
    icon: "🚿",
    summary: "卫浴安装验收，关注密封和排水",
    items: [
      {
        id: "wy_01",
        name: "水路无渗漏",
        desc: "所有水路接头、角阀、龙头安装后检查无渗漏滴水",
        priority: "core",
        why_core: "水路渗漏会导致墙面发霉、地板泡水、殃及楼下，损失远超安装费用",
        inspect_method: "打开所有水龙头和角阀，检查接头处有无渗漏，观察30分钟",
        common_problem: "安装后不逐个检查接头，入住后发现角阀处慢渗，墙面已发霉",
        reference_images: ['az_05_1.jpg', 'az_05_2.jpg']
      },
      {
        id: "wy_02",
        name: "洁具安装密封",
        desc: "马桶和地面、台盆和墙面之间要打防霉密封胶",
        priority: "core",
        why_core: "不打胶缝隙处渗水，导致地面长期潮湿发霉发臭",
        inspect_method: "马桶底部一圈防霉密封胶，台盆与墙面打胶，胶线均匀",
        common_problem: "安装马桶台盆不打密封胶，入住后缝隙渗水发霉发臭",
        reference_images: []
      },
      {
        id: "wy_03",
        name: "排水通畅",
        desc: "所有下水口排水速度正常，无堵塞、无返水",
        priority: "important",
        why_core: "排水不畅会导致地面积水、异味，严重时需要拆开管道疏通",
        inspect_method: "逐个下水口倒水测试，排水顺畅无堵塞",
        common_problem: "安装时建筑垃圾掉入下水管，入住后排水越来越慢才发现堵塞",
        reference_images: ['az_07_1.jpg', 'az_07_2.jpg']
      }
    ]
  },

  "窗帘安装": {
    icon: "🪟",
    summary: "窗帘安装验收，关注牢固和顺滑",
    items: [
      {
        id: "cl_01",
        name: "轨道/罗马杆安装牢固",
        desc: "窗帘轨道或罗马杆安装牢固，拉动顺滑无卡顿",
        priority: "core",
        why_core: "轨道安装不牢会导致窗帘拉拽时脱落，砸伤风险",
        inspect_method: "用力拉拽窗帘检查轨道是否牢固，来回拉动检查是否顺滑",
        common_problem: "轨道只用塑料膨胀管固定在粉刷层上，拉几次就松了",
        reference_images: []
      }
    ]
  },

  // ===== 局部装修专属工种 =====
  "局部拆除": {
    icon: "🔨",
    summary: "局部装修拆除需精准，避免破坏非施工区域",
    items: [
      {
        id: "pcc_01",
        name: "拆除范围准确无多拆",
        desc: "仅拆除改造范围内的瓷砖、洁具、橱柜等，不得超出约定范围",
        priority: "core",
        why_core: "多拆会增加修复成本，破坏不需要改造的区域",
        inspect_method: "对照施工图纸逐项确认拆除范围，标记保留区域",
        common_problem: "施工方为图方便扩大拆除范围，导致额外修复费用"
      },
      {
        id: "pcc_02",
        name: "承重墙和结构未破坏",
        desc: "拆除过程中不得破坏承重墙、梁、柱等结构构件",
        priority: "core",
        why_core: "破坏承重结构影响整栋楼安全，属违法行为",
        inspect_method: "对照原始户型图确认承重墙位置，检查拆除区域是否有结构损伤",
        common_problem: "误拆承重墙或承重墙开洞过大"
      },
      {
        id: "pcc_03",
        name: "管线保护完好",
        desc: "拆除时需保护保留的水管、电线、燃气管线",
        priority: "core",
        why_core: "管线损坏会导致漏水、停电、燃气泄漏等安全隐患",
        inspect_method: "拆除后检查保留管线是否完好，水压和电路是否正常",
        common_problem: "野蛮施工导致暗管破裂，后期才发现漏水"
      },
      {
        id: "pcc_04",
        name: "垃圾及时清运",
        desc: "拆除垃圾每日清运或集中堆放指定位置，不占用公共区域",
        priority: "normal",
        why_core: "",
        inspect_method: "检查楼道和公共区域无堆放建筑垃圾",
        common_problem: "垃圾长期堆放影响邻里关系，物业可能罚款"
      },
      {
        id: "pcc_05",
        name: "下水管道保护到位",
        desc: "拆除前封堵所有下水口，防止碎渣掉入造成堵塞",
        priority: "core",
        why_core: "碎渣掉入下水管道会导致严重堵塞，维修成本极高",
        inspect_method: "拆除前确认下水口已封堵，拆除后检查管道通畅",
        common_problem: "未封堵下水口，瓷砖碎渣掉入导致管道堵塞"
      }
    ]
  },
  "成品保护": {
    icon: "🛡️",
    summary: "局部装修必须做好成品保护，避免施工损坏已装修区域",
    items: [
      {
        id: "pbh_01",
        name: "地面保护膜铺设完整",
        desc: "非施工区域地面铺设专用保护膜，覆盖到位无遗漏",
        priority: "core",
        why_core: "地面未保护会被砂石划伤、重物砸坏，修复成本远高于保护成本",
        inspect_method: "检查所有非施工区域地面是否覆盖保护膜，接缝处是否用胶带密封",
        common_problem: "只铺了部分区域，过道和门口遗漏"
      },
      {
        id: "pbh_02",
        name: "门窗和家具贴保护膜",
        desc: "施工区域附近的门窗、家具、柜体贴保护膜",
        priority: "core",
        why_core: "拆除和施工产生的灰尘和碎渣会划伤门窗和家具表面",
        inspect_method: "检查施工区域2米范围内的门窗和家具是否贴保护膜",
        common_problem: "只保护了大门，忽略了室内门和窗户"
      },
      {
        id: "pbh_03",
        name: "下水口已封堵",
        desc: "所有非施工区域下水口用专用盖或胶带封堵",
        priority: "core",
        why_core: "施工碎渣掉入下水管道会造成严重堵塞",
        inspect_method: "逐个检查下水口是否封堵严实",
        common_problem: "地漏和洗手盆下水口未封堵"
      },
      {
        id: "pbh_04",
        name: "开关面板保护到位",
        desc: "非施工区域的开关插座面板用保护膜覆盖",
        priority: "normal",
        why_core: "",
        inspect_method: "检查面板是否被保护膜覆盖，无灰尘进入",
        common_problem: "面板缝隙进灰导致接触不良"
      }
    ]
  },

  // ===== 精装房改造专属工种 =====
  "原有设施评估": {
    icon: "🔍",
    summary: "精装房改造前必须全面评估原有设施状况，确定改造范围",
    items: [
      {
        id: "lpg_01",
        name: "墙面空鼓检测",
        desc: "用空鼓锤敲击所有墙面，标记空鼓位置",
        priority: "core",
        why_core: "空鼓墙面直接刷漆或贴墙纸会脱落，必须先处理",
        inspect_method: "用空鼓锤逐面敲击，空鼓声音清脆，正常声音沉闷",
        common_problem: "开发商交付的精装房空鼓率普遍偏高，需全部标记处理"
      },
      {
        id: "lpg_02",
        name: "门窗密封性检查",
        desc: "检查所有门窗的密封条、五金件和开关顺畅度",
        priority: "core",
        why_core: "密封性差的门窗隔音隔热差，雨天可能渗水",
        inspect_method: "关闭门窗后用纸条测试密封性，开关是否顺畅无异响",
        common_problem: "密封条老化或安装不到位，推拉门轨道不顺畅"
      },
      {
        id: "lpg_03",
        name: "水电设施检查",
        desc: "检查所有开关插座、水龙头、下水是否正常",
        priority: "core",
        why_core: "水电问题是安全隐患，改造前必须确认现状",
        inspect_method: "逐个测试开关插座，检查水压和排水速度",
        common_problem: "部分插座无地线，水压不足，下水缓慢"
      },
      {
        id: "lpg_04",
        name: "防水状况检查",
        desc: "检查卫生间、厨房、阳台的防水状况",
        priority: "core",
        why_core: "原有防水可能不达标，改造前需确认是否需要重做",
        inspect_method: "检查墙角和管根有无渗水痕迹，必要时做闭水试验",
        common_problem: "精装房防水层薄，闭水试验可能不合格"
      },
      {
        id: "lpg_05",
        name: "墙面平整度检测",
        desc: "用靠尺检测墙面平整度和垂直度",
        priority: "normal",
        why_core: "",
        inspect_method: "2米靠尺检测，平整度误差≤3mm",
        common_problem: "精装房墙面平整度不达标，影响后续刷漆效果"
      },
      {
        id: "lpg_06",
        name: "记录需改造项目清单",
        desc: "将所有需要改造的项目整理成清单，作为施工依据",
        priority: "core",
        why_core: "明确的改造清单避免施工遗漏和增项纠纷",
        inspect_method: "清单应包含项目名称、改造内容、预算和工期",
        common_problem: "口头约定改造范围，后期增项不断"
      }
    ]
  },
  "墙面翻新": {
    icon: "🖌️",
    summary: "精装房墙面翻新需处理好基层，确保新涂层附着牢固",
    items: [
      {
        id: "lqm_01",
        name: "基层处理到位",
        desc: "铲除松动涂层，打磨光滑，修补裂缝和孔洞",
        priority: "core",
        why_core: "基层不处理好，新涂层会起皮脱落",
        inspect_method: "手摸墙面无粉化，目测无裂缝和孔洞",
        common_problem: "直接在旧漆面上刷漆，未做基层处理导致起皮"
      },
      {
        id: "lqm_02",
        name: "底漆涂刷均匀",
        desc: "涂刷一遍底漆，覆盖均匀无遗漏",
        priority: "core",
        why_core: "底漆封闭碱性，增强面漆附着力，不刷底漆面漆易脱落",
        inspect_method: "墙面颜色均匀，无透底现象",
        common_problem: "为省成本不刷底漆，或底漆兑水过多"
      },
      {
        id: "lqm_03",
        name: "面漆颜色均匀无色差",
        desc: "面漆涂刷两遍，颜色一致无流挂",
        priority: "core",
        why_core: "色差和流挂影响美观，修复困难",
        inspect_method: "侧面观察墙面颜色是否均匀，近距离检查有无流挂",
        common_problem: "不同批次漆有色差，涂刷不均匀"
      },
      {
        id: "lqm_04",
        name: "墙纸无气泡无翘边",
        desc: "墙纸铺贴平整，接缝严密，无气泡和翘边",
        priority: "core",
        why_core: "气泡和翘边是墙纸最常见问题，影响美观和使用寿命",
        inspect_method: "近距离检查墙纸表面和接缝，用手摸是否平整",
        common_problem: "胶水涂刷不均匀导致气泡，边角未压实导致翘边"
      },
      {
        id: "lqm_05",
        name: "成品保护恢复",
        desc: "施工完成后清理保护膜，恢复原有设施",
        priority: "normal",
        why_core: "",
        inspect_method: "检查地面、家具、开关面板无漆渍",
        common_problem: "漆渍溅到地板和家具上难以清理"
      }
    ]
  },
  "灯具更换": {
    icon: "💡",
    summary: "精装房更换灯具需确保电路安全和安装牢固",
    items: [
      {
        id: "ldj_01",
        name: "电路负荷匹配",
        desc: "新灯具功率不超过原线路负荷能力",
        priority: "core",
        why_core: "超负荷使用会导致线路过热，存在火灾隐患",
        inspect_method: "确认新灯具总功率≤原开关和线路额定功率",
        common_problem: "多个大功率灯具共用一个回路导致跳闸"
      },
      {
        id: "ldj_02",
        name: "安装牢固无松动",
        desc: "灯具安装牢固，吊灯需用膨胀螺栓固定",
        priority: "core",
        why_core: "灯具掉落可能造成人身伤害",
        inspect_method: "用手轻摇灯具检查是否牢固，吊灯检查固定方式",
        common_problem: "直接用自攻螺丝固定在石膏板上，承重不够"
      },
      {
        id: "ldj_03",
        name: "开关面板匹配",
        desc: "更换的开关面板与灯具控制方式匹配",
        priority: "normal",
        why_core: "",
        inspect_method: "测试每个开关对应的灯具是否正确，双控是否正常",
        common_problem: "双控开关接错线导致控制混乱"
      }
    ]
  },
  "卫浴更换": {
    icon: "🚿",
    summary: "精装房更换卫浴需确保水路连接和排水畅通",
    items: [
      {
        id: "lwy_01",
        name: "水路连接无渗漏",
        desc: "花洒、龙头、角阀连接处无渗漏",
        priority: "core",
        why_core: "渗漏会导致墙面发霉和楼下漏水，维修成本极高",
        inspect_method: "安装后开最大水压运行10分钟，检查所有连接处",
        common_problem: "角阀未拧紧或生料带缠绕不够导致慢渗"
      },
      {
        id: "lwy_02",
        name: "排水顺畅无堵塞",
        desc: "马桶、台盆、地漏排水顺畅",
        priority: "core",
        why_core: "排水不畅影响日常使用，严重时需要拆改",
        inspect_method: "同时打开所有水龙头测试排水速度，马桶连续冲水3次",
        common_problem: "马桶移位后排水坡度不够导致堵塞"
      },
      {
        id: "lwy_03",
        name: "安装位置准确",
        desc: "卫浴设备安装位置与设计方案一致",
        priority: "normal",
        why_core: "",
        inspect_method: "对照设计图检查设备位置、高度和间距",
        common_problem: "马桶坑距不对导致安装后缝隙大"
      },
      {
        id: "lwy_04",
        name: "防水完整无破坏",
        desc: "更换卫浴未破坏原有防水层，管根处补刷防水",
        priority: "core",
        why_core: "管根是防水最薄弱的环节，破坏后极易渗漏",
        inspect_method: "检查管根和墙角防水是否完整，必要时做闭水试验",
        common_problem: "更换马桶时破坏了管根防水，未补做导致渗漏"
      }
    ]
  },
  "家具选购": {
    icon: "🪑",
    summary: "精装房家具选购需关注尺寸匹配、材质环保和安装质量",
    items: [
      {
        id: "ljj_01",
        name: "尺寸与空间匹配",
        desc: "家具尺寸与房间空间匹配，预留足够的活动空间",
        priority: "core",
        why_core: "尺寸不合适会导致空间拥挤或功能缺失，退换成本高",
        inspect_method: "对照户型图和实际测量确认家具尺寸，预留≥60cm通道",
        common_problem: "只看展厅效果未考虑实际空间，买回来放不下"
      },
      {
        id: "ljj_02",
        name: "材质与样品一致",
        desc: "收到的家具材质、颜色与展厅样品或图片一致",
        priority: "core",
        why_core: "货不对板是家具消费最常见的问题",
        inspect_method: "对比订单描述和实物，检查材质标识和检测报告",
        common_problem: "展厅展示实木，交付为板材贴皮"
      },
      {
        id: "ljj_03",
        name: "安装牢固无损坏",
        desc: "家具安装牢固，五金件齐全，无磕碰划伤",
        priority: "core",
        why_core: "安装不牢固影响使用寿命，损坏影响美观",
        inspect_method: "检查所有连接件是否拧紧，抽屉和门板是否顺畅，表面无划痕",
        common_problem: "安装师傅赶工导致螺丝未拧紧，搬运时磕碰"
      },
      {
        id: "ljj_04",
        name: "环保达标无异味",
        desc: "家具甲醛释放量符合国标，无明显刺鼻气味",
        priority: "core",
        why_core: "甲醛超标严重影响健康，尤其对儿童和老人",
        inspect_method: "闻是否有刺鼻气味，要求商家提供环保检测报告",
        common_problem: "新家具甲醛超标，需要长时间通风才能使用"
      }
    ]
  },
  "保洁": {
    icon: "🧹",
    summary: "开荒保洁验收，确保入住前全屋清洁到位",
    items: [
      { id: "bj_1", name: "窗户玻璃无污渍", desc: "所有窗户玻璃内外无水渍、胶渍、灰尘，透光清晰", priority: "core", why_core: "玻璃污渍干固后极难清除，入住后发现需请专业保洁返工", inspect_method: "逆光检查每扇窗户，特别注意角落和边框缝隙", common_problem: "保洁只擦玻璃中间，边角和窗框缝隙残留水泥灰和胶渍" },
      { id: "bj_2", name: "瓷砖缝隙无残留", desc: "所有瓷砖缝隙无水泥残留、无填缝剂溢出", priority: "core", why_core: "缝隙残留影响美观且难以后期清理，属于施工收尾问题", inspect_method: "逐面墙检查瓷砖缝隙，手摸无凸起颗粒", common_problem: "瓦工填缝后未及时清理，干固后保洁也擦不掉" },
      { id: "bj_3", name: "橱柜内部无灰尘", desc: "橱柜、衣柜内部隔板和角落无灰尘和施工残留", priority: "normal", why_core: "", inspect_method: "打开所有柜门，用白手套或纸巾擦拭检查", common_problem: "保洁只擦柜体外部，内部隔板和角落积灰" },
      { id: "bj_4", name: "地漏排水通畅", desc: "所有地漏排水顺畅，无堵塞和积水", priority: "core", why_core: "地漏堵塞会导致卫生间积水，影响使用和卫生", inspect_method: "逐个地漏倒水测试，观察排水速度", common_problem: "施工碎渣掉入地漏未清理，入住后排水越来越慢" },
      { id: "bj_5", name: "开关面板无污渍", desc: "所有开关插座面板无水泥灰、油漆点和指纹", priority: "normal", why_core: "", inspect_method: "逐个检查面板表面和边缘", common_problem: "油漆工刷墙时溅到面板上，干后难以擦除" }
    ]
  },
  "通风": {
    icon: "🌬️",
    summary: "通风阶段验收，确保室内空气质量达标",
    items: [
      { id: "tf_1", name: "甲醛检测达标", desc: "室内甲醛浓度≤0.08mg/m³，符合国标GB/T18883", priority: "core", why_core: "甲醛超标严重危害健康，尤其对儿童和孕妇，不可妥协", inspect_method: "关闭门窗12小时后用甲醛检测仪或试剂盒检测，建议请CMA资质机构检测", common_problem: "用廉价检测盒结果不准，或只测一次就入住" },
      { id: "tf_2", name: "TVOC检测达标", desc: "总挥发性有机物≤0.6mg/m³", priority: "core", why_core: "TVOC超标会引起头晕恶心，长期接触损害肝脏", inspect_method: "专业检测机构采样分析，或使用TVOC检测仪", common_problem: "只关注甲醛忽略TVOC，苯系物同样危害健康" },
      { id: "tf_3", name: "通风时长足够", desc: "自然通风至少30天，期间保持全天开窗", priority: "normal", why_core: "", inspect_method: "记录开窗通风起止日期，确保连续通风", common_problem: "冬天或雨季通风不足就急于入住" },
      { id: "tf_4", name: "无异味残留", desc: "室内无明显刺鼻气味和异味", priority: "normal", why_core: "", inspect_method: "关闭门窗2小时后进入，主观判断有无异味", common_problem: "通风后仍有异味，可能是某些材料持续释放有害物质" }
    ]
  },
  "软装": {
    icon: "🛋️",
    summary: "软装布置验收，确保风格统一和品质达标",
    items: [
      { id: "rz_1", name: "家具无异味", desc: "新家具无刺鼻气味，甲醛释放量符合E1级标准", priority: "core", why_core: "劣质家具甲醛超标是室内污染主要来源之一，危害健康", inspect_method: "打开柜门闻有无刺鼻气味，查看家具环保等级标识", common_problem: "网购便宜家具用劣质板材，甲醛超标数月不散" },
      { id: "rz_2", name: "窗帘遮光达标", desc: "卧室窗帘遮光率≥80%，客厅遮光率≥50%", priority: "normal", why_core: "", inspect_method: "白天拉上窗帘检查透光程度", common_problem: "样品和实际遮光效果差异大，安装后发现遮不住光" },
      { id: "rz_3", name: "家具尺寸合适", desc: "家具尺寸与空间匹配，通道宽度≥60cm", priority: "normal", why_core: "", inspect_method: "用卷尺测量家具与墙面间距，确保通道和活动空间", common_problem: "未精确量尺寸就下单，家具到货后放不下或挡住开关" },
      { id: "rz_4", name: "风格色彩统一", desc: "软装风格与整体装修风格协调，色彩搭配和谐", priority: "normal", why_core: "", inspect_method: "整体审视各空间软装搭配，检查色彩不超过3个主色调", common_problem: "各件软装单独看好，放在一起风格混乱色彩冲突" }
    ]
  }
};
