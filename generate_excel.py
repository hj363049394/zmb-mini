import sys
print("Python version:", sys.version)
print("Starting Excel generation...")

try:
    from openpyxl import Workbook
    print("openpyxl imported successfully")
except ImportError as e:
    print(f"Error importing openpyxl: {e}")
    sys.exit(1)

try:
    import pandas as pd
    print("pandas imported successfully")
except ImportError as e:
    print(f"Error importing pandas: {e}")
    sys.exit(1)

from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils.dataframe import dataframe_to_rows

wb = Workbook()

header_font = Font(bold=True, color="FFFFFF", size=11)
header_fill = PatternFill(start_color="FF6B35", end_color="FF6B35", fill_type="solid")
center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)
thin_border = Border(
    left=Side(style='thin'),
    right=Side(style='thin'),
    top=Side(style='thin'),
    bottom=Side(style='thin')
)

def style_header(ws, num_cols):
    for col in range(1, num_cols + 1):
        cell = ws.cell(row=1, column=col)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = center_align
        cell.border = thin_border

def style_cells(ws, num_rows, num_cols):
    for row in range(2, num_rows + 1):
        for col in range(1, num_cols + 1):
            cell = ws.cell(row=row, column=col)
            cell.border = thin_border
            if col == 1:
                cell.alignment = center_align
            else:
                cell.alignment = left_align

def auto_width(ws):
    for column in ws.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws.column_dimensions[column_letter].width = adjusted_width

ws1 = wb.active
ws1.title = "1-生活场景维度"
data1 = {
    "序号": [1, 2, 3, 4, 5, 6, 7],
    "人群标签": ["签约前比价族", "施工中焦虑族", "验收前恐慌族", "预算失控族", "代子女操办族", "精装房微改族", "投资出租族"],
    "场景描述": [
        "拿了3-5份装修公司报价单，不知道选哪家的小白",
        "已经开工，发现不断增项，想补救但不知道怎么谈",
        "即将进入下一阶段（如水电完工），怕验收被糊弄",
        "装修花超了，想知道钱超在哪、怎么控",
        "父母帮在外地工作的子女盯装修",
        "买了精装房只需局部改造（换门/刷墙）",
        "买房出租，装修追求低成本快速完工"
    ],
    "需求强度": ["🔴 极强", "🔴 强", "🟡 中等", "🟡 中等", "🟡 弱", "🟢 很弱", "🟢 很弱"],
    "产品匹配功能": [
        "清单自检+翻译层+三值勾选",
        "结果页三层分类+复制确认清单+确认话术",
        "清单逐项对照+验收要点+check_suggestion",
        "记账+预算vs实际对比+超支预警(V3)",
        "清单自检（简化交互）",
        "大部分清单项不适用",
        "对质量不敏感，不在意避坑细节"
    ],
    "优先级": ["⭐⭐⭐ P0", "⭐⭐⭐ P0", "⭐⭐ P1", "⭐⭐ P1", "⭐ P2", "❌ 暂不服务", "❌ 暂不服务"]
}
df1 = pd.DataFrame(data1)
for r_idx, row in enumerate(dataframe_to_rows(df1, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws1.cell(row=r_idx, column=c_idx, value=value)
style_header(ws1, len(df1.columns))
style_cells(ws1, len(df1) + 1, len(df1.columns))
auto_width(ws1)
print("Sheet 1 created: 生活场景维度")

ws2 = wb.create_sheet("2-人群身份维度")
data2 = {
    "序号": [1, 2, 3, 4, 5, 6, 7, 8],
    "身份画像": ["装修纯小白", "半懂不懂型", "踩坑康复者", "细节强迫症", "懒人外包型", "时间贫困族", "预算敏感族", "信任困难户"],
    "特征描述": [
        "第一次装修，完全不懂专业术语",
        "网上看了攻略，到现场还是懵",
        "上次装修被坑过，这次不想重蹈覆辙",
        "天生爱研究，每项都要搞清楚为什么",
        "不想研究，只想快速得到结论",
        "工作忙，只有周末能去工地",
        "每一分钱都要算清楚",
        "谁都不信，觉得装修公司都是骗子"
    ],
    "典型行为": [
        '"报价单像天书，每行都要查"',
        '"理论都懂，实操全废"',
        '"上次就是没做闭水试验漏水了"',
        '"为什么要间距15cm？10cm不行吗？"',
        '"你直接告诉我这份报价有没有坑"',
        '"我没空天天盯着每一步"',
        '"超支500块我都要知道花哪了"',
        '"你们是不是也收了回扣？"'
    ],
    "核心诉求": [
        "把专业术语翻译成人话",
        "帮我把知识落地到报价单上",
        "这次要逐项确认不遗漏",
        "不仅告诉我做什么，还要告诉我为什么",
        "极简交互，最少操作出结果",
        "帮我跟踪进度，关键节点提醒我",
        "实时记账，预算对比可视化",
        "证明你是独立立场，不是托"
    ],
    "产品设计对应": [
        "✅ 翻译层（quote_aliases）",
        "✅ 双模式：知识浏览→对照检测",
        "✅ 🔴必须做项优先展示",
        "✅ desc字段详细解释+reason",
        "✅ V3 AI OCR自动识别",
        "✅ 进度路线图+自动推断(V2)",
        "✅ 记账+预算vs实际进度条",
        "✅ 明确标注'参考值'+数据来源"
    ]
}
df2 = pd.DataFrame(data2)
for r_idx, row in enumerate(dataframe_to_rows(df2, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws2.cell(row=r_idx, column=c_idx, value=value)
style_header(ws2, len(df2.columns))
style_cells(ws2, len(df2) + 1, len(df2.columns))
auto_width(ws2)
print("Sheet 2 created: 人群身份维度")

ws3 = wb.create_sheet("3-年龄阶段维度")
data3 = {
    "序号": [1, 2, 3, 4, 5],
    "年龄段": ["22-26岁", "27-35岁", "36-45岁", "46-55岁", "56岁+"],
    "人生阶段": ["刚工作/婚前首套", "新婚/刚需首套", "改善换房/二套", "为子女装修/养老房", "老房翻新"],
    "装修动机": ["父母出资+自己住", "夫妻共同决策", "有经验但仍怕坑", "代决策或自住", "多数已装修完或子女操办"],
    "数字化能力": ["🔴 高（原生数字民）", "🔴 高", "🟡 中高", "🟡 中等（需简单交互）", "🟢 低"],
    "付费意愿": ["🟡 低（依赖父母）", "🔴 中高", "🔴 高（愿为省时间付费）", "🟡 中等", "🟢 低"],
    "目标匹配度": ["🟡 次级——使用者≠付费者", "🔴 核心主力军", "🔴 高价值用户", "🟡 次级——需简化UI", "❌ 非目标用户"],
    "占比预估": ["20%", "40%", "30%", "10%", "0%"]
}
df3 = pd.DataFrame(data3)
for r_idx, row in enumerate(dataframe_to_rows(df3, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws3.cell(row=r_idx, column=c_idx, value=value)
style_header(ws3, len(df3.columns))
style_cells(ws3, len(df3) + 1, len(df3.columns))
auto_width(ws3)
print("Sheet 3 created: 年龄阶段维度")

ws4 = wb.create_sheet("4-核心痛点维度")
data4 = {
    "序号": [1, 2, 3, 4, 5, 6, 7],
    "痛点人群": ["漏项恐慌者", "术语眩晕者", "增项受害者", "质量焦虑者", "预算失控者", "选择困难者", "信息过载者"],
    "恐惧根源": [
        "怕报价故意漏项后期加钱",
        "怕看不懂术语被忽悠",
        "正在经历疯狂增项",
        "怕工人偷工减料",
        "怕花超了不知道超在哪",
        "怕选错装修公司",
        "攻略太多反而更糊涂"
    ],
    "典型内心独白": [
        '"他们是不是故意不写闭水试验？"',
        '"等电位连接是什么？他说的对吗？"',
        '"说好8万现在12万了怎么办？"',
        '"线管真的打了卡子吗？"',
        '"钱都花哪去了？"',
        '"三家报价差两万哪家靠谱？"',
        '"小红书看了100篇更乱了"'
    ],
    "最需要的功能模块": [
        "清单自检——🔴必须做14项优先检查",
        "翻译层——把术语变成报价单常见写法",
        "结果页——复制确认清单+谈判话术",
        "验收模式——逐项拍照确认",
        "记账系统——实时追踪每笔花费",
        "评分系统——多维度打分排名",
        "结构化知识——替代碎片化信息"
    ],
    "PRD对应功能": [
        'checklist.json level="red" 的14项',
        "quote_aliases + common_trap",
        "复制确认清单 + check_suggestion",
        "对照检测模式 + 三值勾选",
        "bookkeeping + budgets集合",
        "V3：10维打分检测",
        "知识浏览模式 + 三级分类筛选"
    ]
}
df4 = pd.DataFrame(data4)
for r_idx, row in enumerate(dataframe_to_rows(df4, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws4.cell(row=r_idx, column=c_idx, value=value)
style_header(ws4, len(df4.columns))
style_cells(ws4, len(df4) + 1, len(df4.columns))
auto_width(ws4)
print("Sheet 4 created: 核心痛点维度")

ws5 = wb.create_sheet("5-情绪记忆维度")
data5 = {
    "序号": [1, 2, 3, 4, 5, 6],
    "情绪阶段": ["天真乐观期", "震惊怀疑期", "焦虑研究期", "对抗博弈期", "疲惫妥协期", "释然后悔期"],
    "情绪状态": ["😊 兴奋+期待", "😨 震惊+不安", "😰 焦虑+狂补功课", "😤 愤怒+对抗", "😩 疲惫+算了", "😌 释然 / 😔 后悔"],
    "触发事件": [
        "刚拿房/定装修公司",
        "拿到第一份报价单",
        "开始网上查攻略",
        "施工中频繁增项",
        "装修中后期",
        "入住后"
    ],
    "用户核心诉求": [
        '"我想看看全过程要做什么"',
        '"这也太贵了吧？有没有坑？"',
        '"强弱电屏蔽到底是什么？"',
        '"这个项目你们报价里没有！"',
        '"就这样吧赶紧结束"',
        '"幸好查了" / "早知道就……"'
    ],
    "产品切入点": [
        "进度路线图全景图",
        "**获客黄金窗口**",
        "知识浏览模式",
        "**价值最高光时刻**",
        "**流失风险点**",
        "口碑传播来源"
    ],
    "关键动作": [
        "浏览10节点了解全局",
        "进入清单开始逐项对照",
        "先学知识再对照检测",
        "用结果页话术去谈判",
        "一键生成结果极简交互",
        "分享给朋友/社交媒体"
    ],
    "运营建议": [
        "引导注册建立进度基线",
        "重点投放获客广告",
        "提供深度内容留住用户",
        "引导分享传播形成裂变",
        "提供快捷路径防流失",
        "设计分享激励机制"
    ]
}
df5 = pd.DataFrame(data5)
for r_idx, row in enumerate(dataframe_to_rows(df5, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws5.cell(row=r_idx, column=c_idx, value=value)
style_header(ws5, len(df5.columns))
style_cells(ws5, len(df5) + 1, len(df5.columns))
auto_width(ws5)
print("Sheet 5 created: 情绪记忆维度")

ws6 = wb.create_sheet("6-行动障碍维度")
data6 = {
    "序号": [1, 2, 3, 4, 5, 6, 7],
    "障碍类型": ["认知瘫痪族", "术语恐惧族", "完美主义族", "时间贫困族", "信任怀疑族", "外包心态族", "价格敏感族"],
    "人群特征": [
        "完全不懂不知从何下手",
        "看到专业词就头大",
        "每项都要研究透才敢勾选",
        "太忙没空逐项检查",
        "不相信工具准确性",
        "觉得应该让专业人来",
        "不愿为工具付费"
    ],
    "具体表现": [
        '"65项太多了我看不下去"',
        '"等电位是什么？不懂就不查了"',
        '"这项我不确定先不勾"',
        '"有空的话会看的"',
        '"这个清单准不准谁写的？"',
        '"我应该请监理而不是用小程序"',
        '"免费吗收费就不用了"'
    ],
    "障碍根因": [
        "信息过载",
        "认知门槛",
        "决策压力",
        "时间成本",
        "信任赤字",
        "角色认知错位",
        "价格门槛"
    ],
    "产品破局策略": [
        "三级分级+风险等级筛选栏",
        "翻译层把术语变人话",
        "允许'不确定'选项",
        "未来AI自动识别",
        "数据透明化+来源标注",
        "定位为'初筛非替代'",
        "V1免费积累用户"
    ],
    "PRD已做的设计": [
        "✅ 🔴🟡🟢三级分类+全部/必须做/建议做/可选筛选",
        "✅ quote_aliases+desc通俗解释",
        "✅ 三值勾选：✅有 / ❌没有 / ❓不确定",
        "🔄 V3规划：OCR 30秒出结果",
        "✅ PRD标注'参考值'定位",
        "✅ 文案：'监理前的自我初筛'",
        "✅ V1全免费V4再转化付费(49元)"
    ],
    "优化建议": [
        "增加'新手引导'逐步展示",
        "提供术语词典快速查询",
        "默认展示'不确定'降低决策压力",
        "开发'极速模式'只看必做项",
        "展示数据来源和更新时间",
        "与监理平台合作导流",
        "设计增值服务包(如深度报告)"
    ]
}
df6 = pd.DataFrame(data6)
for r_idx, row in enumerate(dataframe_to_rows(df6, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws6.cell(row=r_idx, column=c_idx, value=value)
style_header(ws6, len(df6.columns))
style_cells(ws6, len(df6) + 1, len(df6.columns))
auto_width(ws6)
print("Sheet 6 created: 行动障碍维度")

ws7 = wb.create_sheet("7-汇总-用户优先级矩阵")
data7 = {
    "优先级": ["P0 核心", "P0 核心", "P1 重要", "P1 重要", "P2 可转化", "❌ 暂不服务"],
    "用户类型": [
        "签约前小白",
        "施工中增项受害者",
        "验收前恐慌者",
        "预算失控族",
        "代操办父母/改善型有经验者",
        "租房/精装房/投资出租/56岁+"
    ],
    "维度组合特征": [
        "场景#1 + 身份#1/#2 + 年龄27-40 + 痛点#1/#2 + 情绪#2",
        "场景#2 + 身份#3 + 年龄27-45 + 痛点#3 + 情绪#4",
        "场景#3 + 身份#4/#6 + 痛点#4 + 情绪#3",
        "场景#4 + 身份#7 + 痛点#5",
        "身份#5/#8 或 年龄46-55",
        "场景#6/#7 或 年龄56+"
    ],
    "占比预估": ["~40%", "~20%", "~15%", "~10%", "~10%", "~5%"],
    "服务策略": [
        "重点优化清单+翻译层体验",
        "重点优化结果页+话术功能",
        "强化验收清单+拍照记录",
        "强化记账+预算对比可视化",
        "简化交互版本",
        "不投入资源"
    ],
    "关键指标(KPI)": [
        "清单完成率、翻译层使用率",
        "结果页分享率、话术使用率",
        "验收清单打开频次、拍照记录数",
        "记账活跃率、预算设置率",
        "简化版页面停留时长、任务完成率",
        "—"
    ]
}
df7 = pd.DataFrame(data7)
for r_idx, row in enumerate(dataframe_to_rows(df7, index=False, header=True), 1):
    for c_idx, value in enumerate(row, 1):
        ws7.cell(row=r_idx, column=c_idx, value=value)
style_header(ws7, len(df7.columns))
style_cells(ws7, len(df7) + 1, len(df7.columns))
auto_width(ws7)
print("Sheet 7 created: 用户优先级矩阵")

output_path = r"d:\trae_projects\zmb_mini\装明白-六维人群画像分析.xlsx"
wb.save(output_path)
print(f"\n✅ Excel文件已成功生成!")
print(f"📁 文件路径: {output_path}")
print(f"📊 包含7个工作表:")
print(f"   1. 生活场景维度 (7类人群)")
print(f"   2. 人群身份维度 (8类人群)")
print(f"   3. 年龄阶段维度 (5个年龄段)")
print(f"   4. 核心痛点维度 (7类痛点)")
print(f"   5. 情绪记忆维度 (6个阶段)")
print(f"   6. 行动障碍维度 (7类障碍)")
print(f"   7. 汇总-用户优先级矩阵")
