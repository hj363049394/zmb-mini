"""
装明白-六维度深度拆解（装修人群专用版）
每个维度至少15个具体选项，接地气、具体化
"""
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

wb = openpyxl.Workbook()

# ========== 样式 ==========
HEADER_FILL = "3C7E8C"
HEADER_FONT_COLOR = "FFFFFF"
DATA_BG = "F2F6F8"
ROW_ALT_BG = "EAF0F3"
BORDER_COLOR = "C8D6DE"

header_font = Font(name="微软雅黑", size=11, bold=True, color=HEADER_FONT_COLOR)
header_fill = PatternFill("solid", fgColor=HEADER_FILL)
data_font = Font(name="微软雅黑", size=10, color="222222")
serif_font = Font(name="微软雅黑", size=10, color="222222")
center = Alignment(horizontal="center", vertical="center", wrap_text=True)
left_wrap = Alignment(horizontal="left", vertical="center", wrap_text=True)
thin = Side(border_style="thin", color=BORDER_COLOR)
border = Border(left=thin, right=thin, top=thin, bottom=thin)

def set_cell(ws, r, c, val, bold=False, color=None):
    cell = ws.cell(row=r, column=c, value=val)
    cell.font = Font(name="微软雅黑", size=10, bold=bold, color=color or "222222")
    cell.alignment = left_wrap
    cell.border = border
    return cell

# ======================================================================
# Sheet 1: 六维度深度拆解表
# ======================================================================
ws = wb.active
ws.title = "六维度深度拆解"

# ------ 第1行：表头 ------
headers = ["生活场景\n(什么情境下该做什么、怎么做)", "人群身份\n(哪些职业/身份有需求)", "年龄阶段\n(不同年龄段的具体特征)", "核心痛点\n(最深的痛是什么)", "情绪记忆\n(印象最深的尴尬/挫败瞬间)", "行动阻碍\n(阻止他们行动的障碍)"]
for i, h in enumerate(headers, 1):
    cell = ws.cell(row=1, column=i, value=h)
    cell.font = header_font
    cell.fill = header_fill
    cell.alignment = center
    cell.border = border
ws.row_dimensions[1].height = 48

# ------ 数据 ------
# 每个维度至少15条，按行对齐
d1_scene = [  # 生活场景 — 15项
    "刚拿到毛坯房钥匙，站在空荡荡的屋子里不知道第一件事该干什么",
    "装修公司给了报价单但看不懂工艺和材料，不知道该不该签合同",
    "水电交底时工人问开关插座留哪几个位置，完全没概念一脸懵",
    "贴瓷砖前没人告诉你要做排版对缝，铺完了才发现缝隙对不齐",
    "木工进场做吊顶，项目经理让你确定尺寸但你连吊顶有几款都不知道",
    "防水刷完要做闭水试验，邻居楼下催你但你不确定要泡多久的水",
    "油漆工说可以买乳胶漆了，但根本不知道买多少升、哑光还是蛋壳光",
    "装修到一半发现阳台洗衣机地漏位置不对，但水泥已经浇好了",
    "橱柜定制师傅约你复尺，你想改一些尺寸但又怕改了后面对不上",
    "厨卫吊顶安装前没人告诉你要先预埋烟管和浴霸排气管",
    "铺地板时工人说地面不平要自流平找平，你分不清是不是在套路你",
    "马桶浴室柜进场发现预留尺寸太紧凑门关不上，只能换小尺寸",
    "全屋定制安装那天要你现场验收，但你不知道要检查哪些细节",
    "软装阶段想买窗帘但不知道罗马杆还是轨道好，量尺寸也不知道该怎么量",
    "装修尾声发现还有一大堆收尾小活没人管，催项目经理也不来",
]

d2_identity = [  # 人群身份 — 17项
    "互联网程序员：白天996没时间盯工地，只能下班后刷小红书看攻略",
    "体制内/公务员：有固定上下班时间但社交圈固定，靠同事推荐工长",
    "小学/初中老师：暑假才有窗口期装修，工期必须卡在开学前结束",
    "自由职业/自媒体博主：时间灵活但收入不稳定，极度在意预算控制",
    "全职宝妈宝爸：一边带娃一边盯工地，只有孩子午睡和晚上能跑现场",
    "应届毕业生/刚工作年轻人：首套房靠父母赞助，自己不懂又不好意思总问",
    "私企中层管理：收入尚可但经常出差，只能周末去工地看一眼",
    "外卖/快递员：工作时间长且不固定，很少有机会跑建材市场比价",
    "退休父母：替子女盯着工地但不会用智能工具，只能靠手记本记录",
    "医生/护士：排班制随时可能被叫回去，工地经常无人监工",
    "个体商户/小老板：自己忙生意，装修全包给熟人但天天怕被熟人坑",
    "房产中介/置业顾问：见过太多装修翻车案例，轮到自己更加焦虑怕踩坑",
    "设计师/创意行业：审美要求高但不懂施工工艺，效果图和落地差了十万八千里",
    "外企白领：英语办公环境常用但装修中文术语完全陌生，沟通吃力",
    "建筑/工程从业者：自己懂行业规范但正因为懂才知道坑有多深，反而更焦虑",
    "高校学生/在读研究生：租的房子想简单改造但预算极低、没经验",
    "新婚夫妻/情侣：刚领证就装修，两个人的审美和预算标准完全不同天天吵架",
]

d3_age = [  # 年龄阶段 — 15项
    "22-24岁 刚毕业/考编上岸：第一次有自己的空间，连水管走向都分不清，做什么都怕被骗",
    "25-26岁 工作稳定但预算有限：想装好但钱不够，纠结选便宜材料还是延后工期攒钱",
    "27-28岁 准备结婚刚需上车：婚期定了装修必须赶工，每一步都怕延期影响婚礼",
    "29-30岁 第一套房住了一两年想翻新：有了一些经验但发现之前没弄好的地方更让人烦躁",
    "31-33岁 二胎/三胎家庭换大房子：有孩子了装修要考虑环保和安全性，不像第一次那么随意",
    "34-36岁 学区房赶工入学：必须在某个月之前装完晾完才能入住，工期一天都拖不起",
    "37-40岁 改善型换房：第二次装修有经验反而更怕，因为第一次踩过的坑不想再踩一次",
    "40-43岁 事业高峰期：忙到没时间管装修但有预算，渴望有人帮自己打理好一切",
    "44-46岁 给成年子女装婚房：传统观念强信老黄历，但子女想要现代风格，两代人意见冲突",
    "47-50岁 父母帮子女盯装修：不懂小程序也不想学，每次去工地拍照片发微信给子女看",
    "51-55岁 给自己装养老房：注重实用性和便利性，对洗碗机智能家电等新事物既好奇又犹豫",
    "56-60岁 老房翻新自己住：住了二三十年的房子要翻新，舍不得旧家具又不适配新风格",
    "27-30岁 投资出租房简装：一切以成本最低为标准，但对租客入住后的质量问题也没有底",
    "30-35岁 异地买房装修：人在外地工作，房子在老家，只能靠远程指挥和亲戚帮忙",
    "33-38岁 精装房交房改造：开发商给的配置不想用，但改造又怕破坏结构和保修失效",
]

d4_pain = [  # 核心痛点 — 16项
    "完全不知道装修有哪些步骤和流程，被项目经理牵着鼻子走",
    "验收时只会看表面好不好看，工艺有问题完全看不出",
    "工人说的术语根本听不懂，又不好意思当场问显得自己很外行",
    "预算越花越多但回忆不出花在哪了，月底一看账单吓一跳",
    "选材时装修公司带你去的店总比外面贵，但不会拒绝怕尴尬",
    "同一个工种不同工人报价差了快一倍，分不清谁靠谱谁在坑人",
    "某个阶段做完才开始该买的东西，发现订货周期要两周白白等工期",
    "自己记的账和实际花的对不上，家人问起来无法解释",
    "两个人一起装修但信息不同步，一个人买了另一个人又买重复了",
    "入住半年发现的问题（墙裂了、地漏堵了、柜门歪了），找施工方已经失联",
    "被要求加钱的情口太多：这个不在合同里、那个算增项，不加就停工",
    "小红书上看了一堆攻略但越看越乱，每篇文章说的都不一样不知道该信谁",
    "想跟工人沟通自己的需求但对方总说'做不了''没这样做过'，不知道怎么坚持",
    "装修公司和工长互相推诿责任，出问题了都不知道该找谁说理",
    "邻居频繁投诉施工噪音和楼道卫生，跟工人说了也不听，两边不讨好",
    "甲醛到底要通多久、找机构检测怎么选，网上说法太多完全晕了",
]

d5_emotion = [  # 情绪记忆 — 15项
    "去朋友家看到人家装修得很漂亮，想想自己的预算只能装出租房风格，心里酸酸的",
    "水电验收时工人说没问题，但请的第三方监理一来就查出三处隐患，当场觉得好险",
    "装完入住第一晚发现卧室插座被床头柜挡了一半，插头插不进去，气到想砸墙",
    "橱柜装好了才发现洗碗机尺寸预留小了2公分，商家拉走重新定制要多等20天，当场崩溃",
    "亲戚来参观新家说了句'这里怎么弄成这样'，明明自己花了很大心思但被一句话否定",
    "刷小红书看到别人家15万装出30万的效果，自己花了20万还像出租房，怀疑自己被骗了",
    "跟工头吵完架坐在空荡荡的工地上哭，觉得为什么要一个人扛这些",
    "验房时发现卫生间瓷砖空鼓了十几块，工头还说'没事的'，气得当场拍视频留证",
    "装修公司跑路那天，在关着门的公司门口遇到好几个同样被骗的业主，大家互相苦笑",
    "铺完地板当天踩上去就嘎吱响，商家说通铺就这样正常，但你知道这根本不对",
    "装完了才发现全屋配色哪里都不对，跟效果图完全两个样，但钱已经花完了改不动",
    "某宝上买的灯具寄到了打开一看跟图片根本不是同款，卖家还说'实物就这样'",
    "跟设计师沟通了两个月出了三版方案都不满意，又不好意思换人，压着一肚子火",
    "自己去跑建材市场被销售忽悠买了一堆用不上的辅料，回来被家人说了半个月",
    "入住三个月后墙角的踢脚线脱落了，蹲在地上自己粘的时候觉得特别委屈和无力",
]

d6_obstacle = [  # 行动阻碍 — 16项
    "工作太忙只能周末看一次工地，平时工人干成什么样完全不知道",
    "网上查到的验收标准太专业了，什么'阴阳角垂直度±3mm'根本不知道怎么测",
    "没有靠谱的专业人士可咨询，身边有人装过但说'我也忘了'",
    "不知道有哪些验收项目，以为看看表面好不好看就行了",
    "装修公司给的报价单太厚了看不懂，想仔细看但没那个时间精力",
    "想跟工人好好沟通但又怕对方嫌烦，最后都是'算了就这样吧'",
    "没有系统记录工具，今天发现的问题过两天就忘了怎么跟工人说的",
    "买了检测工具但不会用，什么水平仪、靠尺、相位仪，看了视频也不会操作",
    "家人跟自己的意见不统一，想按A方案但对方坚持B方案，只能冷战拖着",
    "装修公司的合同条款看不懂，但已经签了字只能认了不敢撕毁重来",
    "跑了三个建材市场发现价格差别很大，但不知道哪个价位是合理的",
    "想请第三方监理但费用不低，不知道花这个钱值不值得",
    "觉得自己不懂装修也不敢强硬，怕得罪工人他们不好好干活",
    "装修琐事太多，每件事都不大但加起来身心俱疲，后期只想快点结束不管质量了",
    "小红书上的避坑笔记都是碎片化的，看完就忘，没有一个系统性的工具帮落地执行",
    "找不到同样在装修的人交流，很多想法不确定也没人商量，一个人扛很孤独",
]

# 写入数据
max_rows = max(len(d1_scene), len(d2_identity), len(d3_age), len(d4_pain), len(d5_emotion), len(d6_obstacle))
all_data = [d1_scene, d2_identity, d3_age, d4_pain, d5_emotion, d6_obstacle]

for r in range(max_rows):
    excel_row = r + 2
    for c in range(6):
        val = all_data[c][r] if r < len(all_data[c]) else ""
        cell = ws.cell(row=excel_row, column=c + 1, value=val)
        cell.font = data_font
        cell.alignment = left_wrap
        cell.border = border
        # 交替行色
        if r % 2 == 0:
            cell.fill = PatternFill("solid", fgColor=DATA_BG)
        else:
            cell.fill = PatternFill("solid", fgColor=ROW_ALT_BG)
    # 序号列（A列前增加序号）- 用A列前插入序号列需要整体重排，不做了
    ws.row_dimensions[excel_row].height = 52

# 列宽
col_widths = [48, 44, 46, 48, 50, 48]
for i, w in enumerate(col_widths, 1):
    ws.column_dimensions[get_column_letter(i)].width = w

# 冻结首行
ws.freeze_panes = "B2"


# ======================================================================
# Sheet 2: 需求强度评分矩阵
# ======================================================================
ws2 = wb.create_sheet("需求强度评分矩阵")

# 标题
ws2.cell(row=1, column=1, value="各维度需求强度评分（0=无需求 → 4=极强需求）")
ws2.merge_cells("A1:I1")
cell = ws2.cell(row=1, column=1)
cell.font = Font(name="微软雅黑", size=12, bold=True, color=HEADER_FONT_COLOR)
cell.fill = header_fill
cell.alignment = center
ws2.row_dimensions[1].height = 34

# 表头
mh = ["典型用户画像", "生活场景", "人群身份", "年龄阶段", "核心痛点", "情绪记忆", "行动阻碍", "综合评分", "目标优先级"]
for i, h in enumerate(mh, 1):
    cell = ws2.cell(row=2, column=i, value=h)
    cell.font = header_font
    cell.fill = header_fill
    cell.alignment = center
    cell.border = border
ws2.row_dimensions[2].height = 26

def sc(v):
    """强度颜色"""
    if v == 0: return "F0F0F0"
    if v == 1: return "D6E9EE"
    if v == 2: return "A8D5E0"
    if v == 3: return "6FB6C9"
    if v == 4: return "3C7E8C"
    return "FFFFFF"

personas = [
    ("婚房首装 纯小白", 4,4,3,4,3,4, None, "P0 核心"),
    ("学区房赶工 焦虑型", 4,3,3,4,3,4, None, "P0 核心"),
    ("二手房翻新 踩坑康复者", 3,4,3,4,4,3, None, "P0 核心"),
    ("毛坯半包 自主控管型", 3,4,3,4,3,4, None, "P0 核心"),
    ("改善换房 品质追求者", 3,3,4,3,2,3, None, "P1 重点"),
    ("夫妻共管 信息不同步型", 3,3,3,3,3,3, None, "P1 重点"),
    ("远程异地 监工型", 3,3,3,3,3,4, None, "P1 重点"),
    ("全包甩手 保姆型", 3,3,3,3,2,3, None, "P1 重点"),
    ("父母代操办 替子女盯", 2,3,2,3,2,4, None, "P2 次要"),
    ("精装房微改 局改族", 1,1,1,2,1,2, None, "P3 非目标"),
    ("厨卫局部翻新", 2,2,2,3,1,2, None, "P2 次要"),
    ("投资出租 简装族", 1,1,1,2,0,2, None, "P3 非目标"),
    ("单身贵族 首装", 3,2,2,3,2,3, None, "P2 次要"),
    ("养老房 适老化改造", 2,2,2,3,2,3, None, "P2 次要"),
    ("异地置业 远程装修", 3,2,2,3,2,4, None, "P1 重点"),
]

for r_idx, p in enumerate(personas):
    row = 3 + r_idx
    scores = p[1:7]
    total = sum(scores)
    avg = round(total / 6, 1)
    comp = f"{total}/24  ({avg})"
    for c_idx, val in enumerate(p):
        cell = ws2.cell(row=row, column=c_idx + 1, value=val)
        cell.alignment = center
        cell.border = border
        if c_idx == 0:
            cell.font = Font(name="微软雅黑", size=10, bold=True, color="222222")
            cell.fill = PatternFill("solid", fgColor=DATA_BG)
        elif c_idx == 7:
            cell.value = comp
            cell.font = Font(name="微软雅黑", size=10, bold=True, color="333333")
            cell.fill = PatternFill("solid", fgColor=sc(avg))
        elif c_idx == 8:
            cell.font = Font(name="微软雅黑", size=10, bold=True, color="222222")
            cell.fill = PatternFill("solid", fgColor=DATA_BG)
        else:
            cell.value = val
            cell.font = Font(name="微软雅黑", size=11, bold=True, color="FFFFFF" if val >= 3 else "222222")
            cell.fill = PatternFill("solid", fgColor=sc(val))
    ws2.row_dimensions[row].height = 24

# 列宽
widths2 = [26, 12, 12, 12, 12, 12, 12, 14, 14]
for i, w in enumerate(widths2, 1):
    ws2.column_dimensions[get_column_letter(i)].width = w
ws2.freeze_panes = "B3"

# 图例
lr = 3 + len(personas) + 2
ws2.cell(row=lr, column=1, value="图例：").font = Font(name="微软雅黑", size=10, bold=True)
for i, (v, lbl) in enumerate([(0,"无需求"),(1,"较弱"),(2,"中等"),(3,"强烈"),(4,"极强")]):
    cell = ws2.cell(row=lr, column=2+i, value=f"{v} = {lbl}")
    cell.font = data_font
    cell.fill = PatternFill("solid", fgColor=sc(v))
    cell.alignment = center
    cell.border = border


# ======================================================================
# Sheet 3: 维度拆解逻辑说明
# ======================================================================
ws3 = wb.create_sheet("维度拆解逻辑说明")

ws3.cell(row=1, column=1, value="六维度需求因果链 & 拆解逻辑")
ws3.merge_cells("A1:D1")
ws3.cell(row=1, column=1).font = Font(name="微软雅黑", size=13, bold=True, color=HEADER_FONT_COLOR)
ws3.cell(row=1, column=1).fill = header_fill
ws3.cell(row=1, column=1).alignment = center
ws3.row_dimensions[1].height = 36

logic = [
    ("维度", "核心问题", "属于什么层面", "对应装明白功能"),
    ("1. 生活场景", "什么情境触发了「需要知道怎么做」的需求？", "外部触发器 (Trigger)", "装修类型选择、进度时间线、阶段详情"),
    ("2. 人群身份", "不同职业/身份的人需求和表达方式有何不同？", "主体画像 (Persona)", "家庭共享、用户身份系统"),
    ("3. 年龄阶段", "不同人生阶段的需求侧重和精力投入有何差异？", "生命语境 (Context)", "预算模板、UI适配、进度提醒机制"),
    ("4. 核心痛点", "用户在装修中最深最怕的具体问题是什么？", "问题聚焦 (Problem)", "验收清单、记账预算、进度跟踪、吐槽墙"),
    ("5. 情绪记忆", "哪些经历让用户留下了最深的情感烙印？", "情感驱动力 (Motivation)", "吐槽墙（情绪出口）、避坑知识（共鸣交流）、社区互动"),
    ("6. 行动阻碍", "什么具体原因让用户迟迟无法解决问题？", "摩擦力 (Friction)", "三级分级验收、快速模式、AI分析、系统待办"),
]

for r, row_data in enumerate(logic, 2):
    for c, v in enumerate(row_data, 1):
        cell = ws3.cell(row=r, column=c, value=v)
        if r == 2:
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = center
        else:
            cell.font = data_font
            cell.alignment = left_wrap
            if r % 2 == 0:
                cell.fill = PatternFill("solid", fgColor=DATA_BG)
            else:
                cell.fill = PatternFill("solid", fgColor=ROW_ALT_BG)
        cell.border = border
    ws3.row_dimensions[r].height = 32

widths3 = [14, 40, 24, 32]
for i, w in enumerate(widths3, 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

# 拆解逻辑总结
nr = 2 + len(logic) + 1
ws3.cell(row=nr, column=1, value="六维度不是并列分类，而是一条需求因果链：")
ws3.merge_cells(start_row=nr, start_column=1, end_row=nr, end_column=4)
ws3.cell(row=nr, column=1).font = Font(name="微软雅黑", size=11, bold=True, color=HEADER_FONT_COLOR)
ws3.cell(row=nr, column=1).fill = PatternFill("solid", fgColor="D6E9EE")
ws3.cell(row=nr, column=1).alignment = center

chain_items = [
    "🟢 第一步 · 场景触发 → 用户因为某个具体的装修处境开始产生「需要做什么」的意识",
    "🔵 第二步 · 身份介入 → 用户的职业、家庭角色决定了他们有什么资源和沟通方式",
    "🟣 第三步 · 年龄塑造 → 同样的装修需求在25岁和40岁的人身上完全是两回事",
    "🟠 第四步 · 痛点聚焦 → 以上三层叠加让用户产生具体的焦虑和恐惧",
    "🔴 第五步 · 情绪烙印 → 痛点如果未解决就会形成深刻的情感记忆，驱动或阻碍下一步",
    "⚪ 第六步 · 障碍卡位 → 即使知道问题所在，各种障碍让用户无法落地执行",
]
for i, item in enumerate(chain_items):
    r = nr + 1 + i
    ws3.cell(row=r, column=1, value=item)
    ws3.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
    ws3.cell(row=r, column=1).font = data_font
    ws3.cell(row=r, column=1).alignment = left_wrap
    ws3.cell(row=r, column=1).fill = PatternFill("solid", fgColor=DATA_BG)
    ws3.cell(row=r, column=1).border = border
    ws3.row_dimensions[r].height = 26

# 关键结论
nr2 = nr + 1 + len(chain_items) + 1
ws3.cell(row=nr2, column=1, value="关键结论")
ws3.merge_cells(start_row=nr2, start_column=1, end_row=nr2, end_column=4)
ws3.cell(row=nr2, column=1).font = Font(name="微软雅黑", size=11, bold=True, color=HEADER_FONT_COLOR)
ws3.cell(row=nr2, column=1).fill = header_fill
ws3.cell(row=nr2, column=1).alignment = center

conclusions = [
    "1. 核心痛点和行动阻碍是所有装修用户的「通用维度」——几乎每个人都会遇到",
    "2. 情绪记忆是差异最大的维度：踩坑康复者和首次装修小白完全不在一个情感频道上",
    "3. 精装房微改族、投资出租族在六维度上整体需求极弱：核心功能对他们价值密度低",
    "4. 核心目标人群画像：27-35岁+首次装修/半包自管+婚房首装/学区房赶工——六维度综合强度21/24",
    "5. 产品设计启示：围绕「场景+年龄」圈定人群（获客策略），针对「痛点+障碍」做功能设计（转化留存），用「情绪记忆」判断用户当下状态（运营时机）",
]
for i, txt in enumerate(conclusions):
    r = nr2 + 1 + i
    ws3.cell(row=r, column=1, value=txt)
    ws3.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
    ws3.cell(row=r, column=1).font = data_font
    ws3.cell(row=r, column=1).alignment = left_wrap
    ws3.cell(row=r, column=1).fill = PatternFill("solid", fgColor=ROW_ALT_BG)
    ws3.cell(row=r, column=1).border = border
    ws3.row_dimensions[r].height = 28


# ======================================================================
# Sheet 4: 矩阵组合做笔记的说明
# ======================================================================
ws4 = wb.create_sheet("矩阵组合说明")

ws4.cell(row=1, column=1, value="如何基于六维度做矩阵组合 & 生成矩阵笔记")
ws4.merge_cells("A1:E1")
ws4.cell(row=1, column=1).font = Font(name="微软雅黑", size=13, bold=True, color=HEADER_FONT_COLOR)
ws4.cell(row=1, column=1).fill = header_fill
ws4.cell(row=1, column=1).alignment = center
ws4.row_dimensions[1].height = 36

guide_data = [
    ("方法", "说明"),
    ("C(场景) × P(身份) × A(年龄) × N(痛点) × E(情绪) × O(障碍)",
     "从六个维度各取一个标签，组成一个完整的用户画像+痛点场景"),
    ("实战用法①：定位核心用户",
     "先固定 C+A（场景+年龄）= 圈定人群 → 然后遍历 N+O（痛点+障碍）= 找到产品破局点"),
    ("实战用法②：判断用户状态",
     "用 E（情绪记忆）判断用户当前所处的装修阶段：乐观期适合推荐进度规划，对抗期适合验收留痕，疲惫期适合快速模式"),
    ("实战用法③：设计运营内容",
     "特定 C+A 组合 × 特定 N = 该人群最怕什么 → 围绕此写小红书种草文案/避坑文章"),
    ("实战用法④：功能优先级判断",
     "统计 N(痛点)和O(障碍)在目标人群中的出现频率 → 频率最高的需求优先做"),
    ("矩阵笔记模板",
     "每行 = 1个用户故事：| 场景 | 身份 | 年龄 | 痛点 | 情绪 | 障碍 | 一句话用户故事 | 产品对策 | 内容切入点 |"),
]

for r, (k, v) in enumerate(guide_data, 2):
    cell1 = ws4.cell(row=r, column=1, value=k)
    cell2 = ws4.cell(row=r, column=2, value=v)
    ws4.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5)
    if r == 2:
        cell1.font = header_font; cell1.fill = header_fill; cell1.alignment = center
        cell2.font = header_font; cell2.fill = header_fill; cell2.alignment = center
    else:
        cell1.font = Font(name="微软雅黑", size=10, bold=True)
        cell2.font = data_font
        cell2.alignment = left_wrap
        bg = DATA_BG if r % 2 == 0 else ROW_ALT_BG
        cell1.fill = PatternFill("solid", fgColor=bg)
        cell2.fill = PatternFill("solid", fgColor=bg)
    cell1.border = border; cell2.border = border
    cell1.alignment = left_wrap
    ws4.row_dimensions[r].height = 40

widths4 = [38, 60, 20, 20, 20]
for i, w in enumerate(widths4, 1):
    ws4.column_dimensions[get_column_letter(i)].width = w

# 组合示例（简化展平，避免merge冲突）
ex_row = 2 + len(guide_data) + 1
ws4.cell(row=ex_row, column=1, value="组合示例（从Sheet1的六个维度中各选一个，形成完整用户故事）：")
ws4.merge_cells(start_row=ex_row, start_column=1, end_row=ex_row, end_column=5)
ws4.cell(row=ex_row, column=1).font = Font(name="微软雅黑", size=11, bold=True, color=HEADER_FONT_COLOR)
ws4.cell(row=ex_row, column=1).fill = PatternFill("solid", fgColor="D6E9EE")
ws4.cell(row=ex_row, column=1).alignment = left_wrap
ws4.cell(row=ex_row, column=1).border = border

ex_data = [
    "#1 C=毛坯房空屋不知第一步 | P=996程序员 | A=27-28婚房赶工 | N=完全不懂流程 | E=怕装修公司跑路 | O=不敢跟工人强硬",
    "📖 用户故事：一个996程序员拿到婚房钥匙后站空屋里懵了。小红书攻略越看越乱，装修公司说全包就行，但他就是怕被坑。他从小红书上看到有人被装修公司卷款跑路的帖子，每次想到就心头一紧。想去工地看着但每天加班到9点，只能周末去一次。",
    "#2 C=水电交底不知插座留哪 | P=全职宝妈 | A=31-33二胎换房 | N=听不懂术语 | E=橱柜尺寸量错2cm崩溃 | O=琐事太多身心俱疲",
    "📖 用户故事：二胎宝妈一边哄娃一边接水电工电话催她去交底。她翻着小红书上的插座攻略手忙脚乱，根本不知道厨房该留多少插座、要不要给扫地机器人留位。上次装橱柜时洗碗机尺寸量小了2cm的阴影还在，每天提心吊胆怕又出幺蛾子。",
]

for i, txt in enumerate(ex_data):
    r = ex_row + 1 + i
    ws4.cell(row=r, column=1, value=txt)
    ws4.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws4.cell(row=r, column=1).font = Font(name="微软雅黑", size=10, color="222222", bold=("📖" not in txt))
    ws4.cell(row=r, column=1).alignment = left_wrap
    ws4.cell(row=r, column=1).border = border
    bg = DATA_BG if i % 2 == 0 else ROW_ALT_BG
    ws4.cell(row=r, column=1).fill = PatternFill("solid", fgColor=bg)
    ws4.row_dimensions[r].height = 48 if "📖" in txt else 22

ex3_row = ex_row + 1 + len(ex_data) + 1
ws4.cell(row=ex3_row, column=1, value="组合公式：C(场景) × P(身份) × A(年龄) × N(痛点) × E(情绪记忆) × O(行动阻碍)")
ws4.merge_cells(start_row=ex3_row, start_column=1, end_row=ex3_row, end_column=5)
ws4.cell(row=ex3_row, column=1).font = Font(name="微软雅黑", size=10, bold=True, color=HEADER_FONT_COLOR)
ws4.cell(row=ex3_row, column=1).fill = PatternFill("solid", fgColor=ROW_ALT_BG)
ws4.cell(row=ex3_row, column=1).alignment = center
ws4.cell(row=ex3_row, column=1).border = border

# 使用说明行
usage_row = ex3_row + 2
usage_lines = [
    "「矩阵笔记」生成方法：固定C+A → 遍历N+O → 用E判断状态 → 输出一个完整的用户故事",
    "故事 = 场景描述 + 画像特征 + 具体痛点 + 情绪状态 + 卡在哪里 + 装明白怎么帮他/她",
    "有效组合总量：15×17×15×16×15×16 ≈ 1,468万种组合 → 实战中先固定C+A再每行一条",
]
for i, txt in enumerate(usage_lines):
    r = usage_row + i
    ws4.cell(row=r, column=1, value=txt)
    ws4.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws4.cell(row=r, column=1).font = data_font
    ws4.cell(row=r, column=1).alignment = left_wrap
    ws4.cell(row=r, column=1).border = border
    ws4.cell(row=r, column=1).fill = PatternFill("solid", fgColor=DATA_BG)
    ws4.row_dimensions[r].height = 28


# ========== 保存 ==========
output = "D:\\GitHub-Project\\zmb-mini\\装明白-六维度深度拆解.xlsx"
wb.save(output)
print(f"✅ 已生成: {output}")
