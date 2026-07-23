#!/usr/bin/env python3
"""将装明白知识库内容资料库 V1.0 的 18 个大类分别生成 PDF 文档"""

import re
import os
from markdown_pdf import MarkdownPdf, Section

# 配置
INPUT_FILE = "/workspace/docs/装明白-知识库内容资料库-V1.0.md"
OUTPUT_DIR = "/workspace/docs/知识库PDF"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# CSS for Chinese font rendering
CSS = """
body {
    font-family: "Noto Sans CJK SC", "Noto Serif CJK SC", sans-serif;
    font-size: 11pt;
    line-height: 1.8;
    color: #333333;
}
h1 {
    font-size: 18pt;
    color: #1a1a1a;
    border-bottom: 2px solid #C2410C;
    padding-bottom: 6px;
    margin-top: 24px;
}
h2 {
    font-size: 15pt;
    color: #C2410C;
    margin-top: 20px;
    border-bottom: 1px solid #e0e0e0;
    padding-bottom: 4px;
}
h3 {
    font-size: 13pt;
    color: #444444;
    margin-top: 16px;
}
h4 {
    font-size: 12pt;
    color: #555555;
    margin-top: 12px;
}
table {
    border-collapse: collapse;
    width: 100%;
    margin: 10px 0;
    font-size: 10pt;
}
table th {
    background-color: #FFF7ED;
    color: #C2410C;
    padding: 6px 8px;
    border: 1px solid #ddd;
    text-align: left;
}
table td {
    padding: 5px 8px;
    border: 1px solid #ddd;
    vertical-align: top;
}
blockquote {
    border-left: 3px solid #C2410C;
    padding-left: 12px;
    color: #666666;
    background: #f9f9f9;
    margin: 10px 0;
    padding: 8px 12px;
}
code {
    background: #f5f5f5;
    padding: 2px 4px;
    border-radius: 3px;
    font-size: 10pt;
}
pre {
    background: #f5f5f5;
    padding: 10px;
    border-radius: 4px;
    font-size: 9pt;
    overflow-x: auto;
}
ul, ol {
    padding-left: 24px;
}
li {
    margin: 4px 0;
}
hr {
    border: none;
    border-top: 1px solid #e0e0e0;
    margin: 16px 0;
}
"""

# 大类名称映射（用于文件名）
CATEGORY_NAMES = {
    "①": "01_工种验收标准",
    "②": "02_装修标准规范库",
    "③": "03_装修前期规划",
    "④": "04_装修合同与法律保障",
    "⑤": "05_装修预算与成本控制",
    "⑥": "06_装修材料选购指南",
    "⑦": "07_装修工期与流程管理",
    "⑧": "08_室内设计与空间规划",
    "⑨": "09_装修风格与软装搭配",
    "⑩": "10_室内环境与健康",
    "⑪": "11_老房翻新与局部改造",
    "⑫": "12_智能家居与设备选购",
    "⑬": "13_去家务化免打理装修",
    "⑭": "14_装修翻车避坑",
    "⑮": "15_装修前必买物品清单",
    "⑯": "16_不同家庭结构装修差异化方案",
    "⑰": "17_施工流程与验收标准",
    "⑱": "18_软装采购清单",
}

def read_markdown(filepath):
    with open(filepath, "r", encoding="utf-8") as f:
        return f.read()

def split_categories(content):
    """按 ## ① ~ ## ⑱ 拆分大类"""
    # 匹配所有 ## 数字标题
    pattern = r'(^## [①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱] .*$)'
    parts = re.split(pattern, content, flags=re.MULTILINE)

    # parts[0] = 前言/头部（标题、目录等）
    # parts[1] = ## ① 标题, parts[2] = ① 内容
    # parts[3] = ## ② 标题, parts[4] = ② 内容, ...
    header = parts[0]
    categories = {}

    for i in range(1, len(parts), 2):
        title_line = parts[i].strip()
        body = parts[i + 1] if i + 1 < len(parts) else ""
        # 提取编号
        num_match = re.match(r'## ([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱])', title_line)
        if num_match:
            num = num_match.group(1)
            categories[num] = {
                "title": title_line,
                "body": body.strip()
            }

    return header, categories

def extract_header_info(content):
    """提取文档头部信息（标题、版本、用途等）"""
    lines = content.split("\n")
    header_lines = []
    for line in lines:
        if line.startswith("## "):
            break
        header_lines.append(line)
    return "\n".join(header_lines).strip()

def generate_pdf(num, cat_info, header_info):
    """为单个大类生成 PDF"""
    filename = CATEGORY_NAMES.get(num, f"category_{num}")
    output_path = os.path.join(OUTPUT_DIR, f"装明白知识库-{filename}.pdf")

    title_text = cat_info["title"].replace("## ", "")
    body_text = cat_info["body"]

    # 构建完整的 markdown 内容
    full_md = f"""# {title_text}

---

{body_text}

---

> 本文档内容来源于《装明白 · 知识库内容资料库 V1.0》
> 仅供装明白产品内部参考使用
"""

    pdf = MarkdownPdf(toc_level=2)
    pdf.add_section(Section(full_md, toc=False), user_css=CSS)
    pdf.save(output_path)
    print(f"  已生成: {output_path}")
    return output_path

def main():
    print("=" * 60)
    print("装明白 · 知识库内容资料库 V1.0 — PDF 生成")
    print("=" * 60)

    content = read_markdown(INPUT_FILE)
    header_info = extract_header_info(content)
    header, categories = split_categories(content)

    print(f"\n共识别 {len(categories)} 个大类\n")

    generated = []
    for num in sorted(categories.keys(), key=lambda x: list(CATEGORY_NAMES.keys()).index(x)):
        cat_info = categories[num]
        title = cat_info["title"].replace("## ", "")
        print(f"正在生成 [{num}] {title} ...")
        path = generate_pdf(num, cat_info, header_info)
        generated.append((num, title, path))

    print(f"\n{'=' * 60}")
    print(f"全部完成！共生成 {len(generated)} 份 PDF 文件")
    print(f"输出目录: {OUTPUT_DIR}")
    print(f"{'=' * 60}")

    # 列出所有生成的文件
    print("\n生成的文件列表:")
    for num, title, path in generated:
        fname = os.path.basename(path)
        size_kb = os.path.getsize(path) / 1024
        print(f"  [{num}] {fname} ({size_kb:.1f} KB)")

if __name__ == "__main__":
    main()