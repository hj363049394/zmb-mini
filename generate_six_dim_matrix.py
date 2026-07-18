"""
生成装明白六维人群画像需求Excel
格式参照用户提供的截图:
- Sheet1: 六维度需求列表（生活场景/人群身份/年龄阶段/核心痛点/情绪记忆/行动障碍）
- Sheet2: 六维度需求强度矩阵
- Sheet3: 矩阵组合示例
- Sheet4: 拆解逻辑说明
"""
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

wb = openpyxl.Workbook()

# ========== 样式定义 ==========
# 颜色参考用户截图：深青色背景 + 白色文字 标题 / 浅色背景 数据行
TEAL = "1F7A8C"        # 深青色
TEAL_LIGHT = "D6E9EE"  # 浅青色（数据行）
WHITE = "FFFFFF"
GRAY_BORDER = "BFBFBF"

header_font = Font(name="微软雅黑", size=12, bold=True, color=WHITE)
header_fill = PatternFill("solid", fgColor=TEAL)
data_font = Font(name="微软雅黑", size=10, color="222222")
data_fill = PatternFill("solid", fgColor=TEAL_LIGHT)
center = Alignment(horizontal="center", vertical="center", wrap_text=True)
left = Alignment(horizontal="left", vertical="center", wrap_text=True)
thin = Side(border_style="thin", color=GRAY_BORDER)
border = Border(left=thin, right=thin, top=thin, bottom=thin)


def style_header(ws, row, ncols, height=32):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = center
        cell.border = border
    ws.row_dimensions[row].height = height


def style_data(ws, row, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.font = data_font
        cell.fill = data_fill
        cell.alignment = left
        cell.border = border


# ========== Sheet 1: 六维度需求列表 ==========
ws1 = wb.active
ws1.title = "六维度需求列表"

# 表头
headers = ["生活场景", "人群身份", "年龄阶段", "核心痛点", "情绪记忆", "行动障碍"]
for i, h in enumerate(headers, 1):
    ws1.cell(row=1, column=i, value=h)
style_header(ws1, 1, 6, 30)

# 数据（每个维度单独维护一个列表，按行展开）
# 行数 = max(各维度行数)
data = {
    "生活场景": [
        "婚房首装", "二手房翻新", "学区房赶工", "改善型换房", "老房翻新",
        "精装房微改", "局部翻新(厨卫)", "异地置业", "投资出租装修", "父母养老房",
    ],
    "人群身份": [
        "首次装修纯小白", "踩坑康复者(二次装修)", "半包/清包自主管理者", "全包甩手掌柜",
        "夫妻共管型", "代子女操办型父母", "远程异地监工型", "改善型品质追求者",
        "投资客", "出租房业主",
    ],
    "年龄阶段": [
        "22-26岁 刚工作/婚前", "27-35岁 新婚/刚需首套", "36-45岁 改善换房/二套",
        "46-55岁 代子女或自住", "56岁+ 老房翻新",
    ],
    "核心痛点": [
        "流程盲区型", "验收恐慌型", "预算失控型", "信息不对称型",
        "时间匮乏型", "决策瘫痪型", "协同困难型", "情绪压抑型",
    ],
    "情绪记忆": [
        "天真乐观期", "震惊怀疑期", "焦虑研究期", "对抗博弈期",
        "疲惫妥协期", "释然后悔期",
    ],
    "行动障碍": [
        "认知障碍", "时间障碍", "距离障碍", "信任障碍",
        "沟通障碍", "经济障碍", "数字化障碍", "决策障碍",
    ],
}

max_rows = max(len(v) for v in data.values())
for r in range(max_rows):
    excel_row = r + 2
    for c, key in enumerate(headers, 1):
        v = data[key][r] if r < len(data[key]) else ""
        ws1.cell(row=excel_row, column=c, value=v)
    style_data(ws1, excel_row, 6)
    ws1.row_dimensions[excel_row].height = 28

# 列宽
widths = [22, 28, 28, 18, 18, 18]
for i, w in enumerate(widths, 1):
    ws1.column_dimensions[get_column_letter(i)].width = w

# 冻结首行
ws1.freeze_panes = "A2"


# ========== Sheet 2: 六维度需求强度矩阵 ==========
ws2 = wb.create_sheet("六维度需求强度矩阵")

ws2.cell(row=1, column=1, value="需求强度热力矩阵 (0=无需求 1=弱 2=中 3=强 4=极强)")
ws2.merge_cells("A1:H1")
ws2.cell(row=1, column=1).font = Font(name="微软雅黑", size=13, bold=True, color=WHITE)
ws2.cell(row=1, column=1).fill = header_fill
ws2.cell(row=1, column=1).alignment = center
ws2.row_dimensions[1].height = 32

# 二级表头
matrix_headers = ["人群画像", "生活场景", "人群身份", "年龄阶段", "核心痛点", "情绪记忆", "行动障碍", "综合强度"]
for i, h in enumerate(matrix_headers, 1):
    ws2.cell(row=2, column=i, value=h)
style_header(ws2, 2, len(matrix_headers), 28)

# 典型人群画像 x 六维度 的需求强度
personas = [
    # 名称, 场景, 身份, 年龄, 痛点, 情绪, 障碍, 综合
    ("婚房首装小白", 4, 4, 3, 4, 2, 4, "21"),
    ("学区房赶工型", 4, 3, 3, 4, 3, 4, "21"),
    ("改善换房经验型", 3, 3, 4, 3, 2, 3, "18"),
    ("踩坑康复者(二次)", 3, 4, 3, 4, 4, 3, "21"),
    ("半包自管型", 3, 4, 3, 4, 3, 4, "21"),
    ("全包甩手型", 3, 3, 3, 3, 2, 3, "17"),
    ("夫妻共管型", 3, 3, 4, 3, 3, 3, "19"),
    ("代子女父母型", 3, 3, 2, 3, 2, 4, "17"),
    ("远程异地监工型", 3, 3, 3, 3, 3, 4, "19"),
    ("精装房微改族", 1, 1, 1, 2, 1, 2, "8"),
    ("局部改造(厨卫)", 2, 2, 2, 3, 1, 2, "12"),
    ("投资出租族", 1, 1, 1, 2, 0, 2, "7"),
    ("养老房父母自住", 2, 2, 2, 3, 2, 3, "14"),
    ("单身贵族首装", 3, 2, 2, 3, 2, 3, "15"),
]

# 强度颜色映射（视觉化）
def strength_color(v):
    if v == 0:
        return "F0F0F0"
    if v == 1:
        return "D6E9EE"
    if v == 2:
        return "A8D5E0"
    if v == 3:
        return "6FB6C9"
    if v == 4:
        return "1F7A8C"
    return WHITE

start_row = 3
for r_idx, p in enumerate(personas):
    row = start_row + r_idx
    for c_idx, val in enumerate(p):
        cell = ws2.cell(row=row, column=c_idx + 1, value=val)
        cell.font = data_font
        cell.alignment = center
        cell.border = border
        if c_idx > 0 and c_idx < 7:
            cell.fill = PatternFill("solid", fgColor=strength_color(val))
        elif c_idx == 7:
            # 综合强度列高亮
            try:
                avg = round(sum(p[1:7]) / 6, 1)
                cell.value = f"{sum(p[1:7])}/24 ({avg})"
                cell.fill = PatternFill("solid", fgColor=strength_color(int(avg)))
                cell.font = Font(name="微软雅黑", size=10, bold=True, color="222222")
            except Exception:
                pass
        else:
            cell.fill = data_fill
            cell.alignment = left
    ws2.row_dimensions[row].height = 24

# 列宽
widths2 = [22, 14, 14, 14, 14, 14, 14, 20]
for i, w in enumerate(widths2, 1):
    ws2.column_dimensions[get_column_letter(i)].width = w
ws2.freeze_panes = "B3"

# 图例
legend_row = start_row + len(personas) + 2
ws2.cell(row=legend_row, column=1, value="图例：")
ws2.cell(row=legend_row, column=1).font = Font(name="微软雅黑", size=10, bold=True)
legend_labels = [(0, "无需求"), (1, "弱"), (2, "中"), (3, "强"), (4, "极强")]
for i, (v, lbl) in enumerate(legend_labels):
    cell = ws2.cell(row=legend_row, column=2 + i, value=f"{v}={lbl}")
    cell.fill = PatternFill("solid", fgColor=strength_color(v))
    cell.alignment = center
    cell.border = border
    cell.font = data_font


# ========== Sheet 3: 拆解逻辑说明 ==========
ws3 = wb.create_sheet("拆解逻辑说明")

ws3.cell(row=1, column=1, value="六维度拆解逻辑：需求因果链")
ws3.merge_cells("A1:C1")
ws3.cell(row=1, column=1).font = Font(name="微软雅黑", size=14, bold=True, color=WHITE)
ws3.cell(row=1, column=1).fill = header_fill
ws3.cell(row=1, column=1).alignment = center
ws3.row_dimensions[1].height = 36

logic_rows = [
    ("维度", "回答的问题", "链路角色 / 对应装明白功能"),
    ("生活场景", "什么情境触发了装修需求？", "触发器 (Trigger) — 装修类型选择、进度时间线"),
    ("人群身份", "谁是这件事的利益相关者？", "主体 (Who) — 家庭共享、用户身份系统"),
    ("年龄阶段", "什么生命阶段在塑造需求形态？", "语境 (Context) — 预算模板、UI复杂度"),
    ("核心痛点", "具体痛在哪里？", "问题 (Problem) — 验收清单、记账预算、进度跟踪"),
    ("情绪记忆", "什么情绪在驱动或阻碍行动？", "动机 (Motivation) — 吐槽墙、避坑知识库"),
    ("行动障碍", "什么阻止了用户采取行动？", "摩擦力 (Friction) — 三级分级验收、快速模式、AI分析"),
]

for r, row_data in enumerate(logic_rows, 2):
    for c, v in enumerate(row_data, 1):
        cell = ws3.cell(row=r, column=c, value=v)
        if r == 2:
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = center
        else:
            cell.font = data_font
            cell.fill = data_fill
            cell.alignment = left
        cell.border = border
    ws3.row_dimensions[r].height = 32

# 列宽
widths3 = [16, 36, 50]
for i, w in enumerate(widths3, 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

# 关键判断
notes_row = 2 + len(logic_rows) + 2
ws3.cell(row=notes_row, column=1, value="关键判断")
ws3.merge_cells(start_row=notes_row, start_column=1, end_row=notes_row, end_column=3)
ws3.cell(row=notes_row, column=1).font = Font(name="微软雅黑", size=12, bold=True, color=WHITE)
ws3.cell(row=notes_row, column=1).fill = header_fill
ws3.cell(row=notes_row, column=1).alignment = center

notes = [
    "1. 六维度构成一条从外部到内部的因果链：场景触发 → 主体介入 → 语境塑造 → 问题聚焦 → 情绪驱动 → 行动受阻",
    "2. 核心痛点 和 行动障碍 是通用维度（几乎所有装修用户都有），其余四个是条件维度",
    "3. 情绪记忆是差异最大的维度：踩坑康复者(0.95) vs 投资出租族(0.15)",
    "4. 精装房微改族和投资出租族在六维度上整体需求极弱，不是装明白的目标用户",
    "5. 核心目标用户：27-45岁、首次或二次装修、毛坯房/二手房、半包自管型 — 六维度综合需求强度最高",
    "6. 后续可基于矩阵组合生成『矩阵笔记』：任一场景 x 任一身份 x 任一年龄 x ... 组合出具体用户故事",
]
for i, txt in enumerate(notes):
    r = notes_row + 1 + i
    ws3.cell(row=r, column=1, value=txt)
    ws3.merge_cells(start_row=r, start_column=1, end_row=r, end_column=3)
    ws3.cell(row=r, column=1).font = data_font
    ws3.cell(row=r, column=1).fill = data_fill
    ws3.cell(row=r, column=1).alignment = left
    ws3.cell(row=r, column=1).border = border
    ws3.row_dimensions[r].height = 30


# ========== Sheet 4: 矩阵组合示例 ==========
ws4 = wb.create_sheet("矩阵组合示例")

ws4.cell(row=1, column=1, value="矩阵组合示例：六维度交叉生成用户故事")
ws4.merge_cells("A1:G1")
ws4.cell(row=1, column=1).font = Font(name="微软雅黑", size=14, bold=True, color=WHITE)
ws4.cell(row=1, column=1).fill = header_fill
ws4.cell(row=1, column=1).alignment = center
ws4.row_dimensions[1].height = 36

comb_headers = ["#", "生活场景", "人群身份", "年龄阶段", "核心痛点", "情绪记忆", "行动障碍"]
for i, h in enumerate(comb_headers, 1):
    ws4.cell(row=2, column=i, value=h)
style_header(ws4, 2, len(comb_headers), 28)

# 矩阵组合示例（参考用户截图第二张的连线逻辑：出国点餐/全新互动 x 大学毕业生/工作3-5年 x 表达紧张型/紧张状态）
combos = [
    [1, "婚房首装", "首次装修纯小白", "27-35岁 新婚/刚需", "流程盲区型", "天真乐观期", "认知障碍"],
    [2, "学区房赶工", "首次装修纯小白", "27-35岁 新婚/刚需", "时间匮乏型", "焦虑研究期", "时间障碍"],
    [3, "二手房翻新", "踩坑康复者(二次)", "36-45岁 改善换房", "验收恐慌型", "对抗博弈期", "信任障碍"],
    [4, "改善型换房", "夫妻共管型", "27-35岁 新婚/刚需", "协同困难型", "震惊怀疑期", "沟通障碍"],
    [5, "毛坯半包", "半包/清包自主管理者", "36-45岁 改善换房", "预算失控型", "焦虑研究期", "经济障碍"],
    [6, "全包甩手", "全包甩手掌柜", "27-35岁 新婚/刚需", "验收恐慌型", "疲惫妥协期", "时间障碍"],
    [7, "异地置业", "远程异地监工型", "27-35岁 新婚/刚需", "信息不对称型", "焦虑研究期", "距离障碍"],
    [8, "代子女装修", "代子女操办型父母", "46-55岁", "数字化障碍型", "震惊怀疑期", "数字化障碍"],
    [9, "精装房微改", "改善型品质追求者", "36-45岁 改善换房", "决策瘫痪型", "天真乐观期", "决策障碍"],
    [10, "老房翻新", "全包甩手掌柜", "46-55岁", "预算失控型", "疲惫妥协期", "时间障碍"],
    [11, "婚房首装", "夫妻共管型", "22-26岁 刚工作", "协同困难型", "天真乐观期", "认知障碍"],
    [12, "投资出租", "投资客", "36-45岁 改善换房", "预算失控型", "释然后悔期", "经济障碍"],
    [13, "局部改造(厨卫)", "首次装修纯小白", "27-35岁 新婚/刚需", "信息不对称型", "对抗博弈期", "认知障碍"],
    [14, "养老房", "代子女操办型父母", "46-55岁", "时间匮乏型", "疲惫妥协期", "数字化障碍"],
]

for r_idx, combo in enumerate(combos):
    row = 3 + r_idx
    for c_idx, val in enumerate(combo, 1):
        cell = ws4.cell(row=row, column=c_idx, value=val)
        cell.font = data_font
        cell.fill = data_fill
        cell.alignment = left if c_idx > 1 else center
        cell.border = border
    ws4.row_dimensions[row].height = 26

# 列宽
widths4 = [6, 18, 24, 22, 18, 18, 18]
for i, w in enumerate(widths4, 1):
    ws4.column_dimensions[get_column_letter(i)].width = w
ws4.freeze_panes = "A3"

# 使用说明
usage_row = 3 + len(combos) + 2
ws4.cell(row=usage_row, column=1, value="使用说明")
ws4.merge_cells(start_row=usage_row, start_column=1, end_row=usage_row, end_column=7)
ws4.cell(row=usage_row, column=1).font = Font(name="微软雅黑", size=12, bold=True, color=WHITE)
ws4.cell(row=usage_row, column=1).fill = header_fill
ws4.cell(row=usage_row, column=1).alignment = center

usage_lines = [
    "矩阵组合方法：从6个维度各取1个标签，组合出1个具体用户故事（共 10×10×5×8×6×8 ≈ 192,000 种可能）",
    "实战做法：先固定场景 + 年龄（圈定目标人群）→ 再遍历痛点 + 障碍（找到产品破局点）→ 最后用情绪记忆判断用户当下状态",
    "生成『矩阵笔记』：每行 = 1个用户故事，包含『画像 + 痛点场景 + 情绪曲线 + 行动路径 + 装明白解决方案』",
]
for i, txt in enumerate(usage_lines):
    r = usage_row + 1 + i
    ws4.cell(row=r, column=1, value=txt)
    ws4.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
    ws4.cell(row=r, column=1).font = data_font
    ws4.cell(row=r, column=1).fill = data_fill
    ws4.cell(row=r, column=1).alignment = left
    ws4.cell(row=r, column=1).border = border
    ws4.row_dimensions[r].height = 30


# ========== 保存 ==========
output_path = "D:\\GitHub-Project\\zmb-mini\\装明白-六维需求矩阵.xlsx"
wb.save(output_path)
print(f"已保存: {output_path}")
