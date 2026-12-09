"""Render the database design Markdown source as a readable Word document."""

from pathlib import Path
import re

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs/reports/四川麻将系统数据库设计说明.md"
OUTPUT = ROOT / "docs/reports/四川麻将系统数据库设计说明.docx"


def font(style, family, size, bold=False, color=(32, 48, 42)):
    style.font.name = family
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.color.rgb = RGBColor(*color)
    style.element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), family)


def inline(paragraph, value):
    pieces = re.split(r"(`[^`]+`|\*\*[^*]+\*\*)", value)
    for piece in pieces:
        if not piece:
            continue
        if piece.startswith("`") and piece.endswith("`"):
            run = paragraph.add_run(piece[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9)
            run.font.color.rgb = RGBColor(29, 86, 66)
        elif piece.startswith("**") and piece.endswith("**"):
            paragraph.add_run(piece[2:-2]).bold = True
        else:
            paragraph.add_run(piece)


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def table(document, rows):
    matrix = [[cell.strip() for cell in line.strip().strip("|").split("|")] for line in rows]
    if len(matrix) > 1 and all(re.fullmatch(r":?-{3,}:?", cell) for cell in matrix[1]):
        del matrix[1]
    if not matrix:
        return
    columns = len(matrix[0])
    item = document.add_table(rows=0, cols=columns)
    item.style = "Table Grid"
    item.alignment = WD_TABLE_ALIGNMENT.CENTER
    item.autofit = True
    for row_index, values in enumerate(matrix):
        cells = item.add_row().cells
        for column, value in enumerate(values[:columns]):
            cells[column].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            paragraph = cells[column].paragraphs[0]
            paragraph.paragraph_format.space_after = Pt(0)
            inline(paragraph, value)
            if row_index == 0:
                shade(cells[column], "DDEDE3")
                for run in paragraph.runs:
                    run.bold = True
            elif row_index % 2 == 0:
                shade(cells[column], "F6F8F4")
    document.add_paragraph().paragraph_format.space_after = Pt(0)


document = Document()
section = document.sections[0]
section.page_width = Cm(21)
section.page_height = Cm(29.7)
section.top_margin = Cm(2.1)
section.bottom_margin = Cm(1.9)
section.left_margin = Cm(2.2)
section.right_margin = Cm(2.2)

styles = document.styles
font(styles["Normal"], "宋体", 10.5)
styles["Normal"].paragraph_format.line_spacing = 1.28
styles["Normal"].paragraph_format.space_after = Pt(6)
font(styles["Title"], "黑体", 20, True, (20, 70, 52))
styles["Title"].paragraph_format.space_after = Pt(10)
font(styles["Heading 1"], "黑体", 13, True, (20, 79, 59))
styles["Heading 1"].paragraph_format.space_before = Pt(14)
styles["Heading 1"].paragraph_format.space_after = Pt(7)
styles["Heading 1"].paragraph_format.keep_with_next = True
font(styles["Heading 2"], "黑体", 11.5, True, (32, 75, 58))
styles["Heading 2"].paragraph_format.space_before = Pt(11)
styles["Heading 2"].paragraph_format.space_after = Pt(5)
styles["Heading 2"].paragraph_format.keep_with_next = True
for style_name in ("List Bullet", "List Number"):
    font(styles[style_name], "宋体", 10.5)
    styles[style_name].paragraph_format.space_after = Pt(3)

header = section.header.paragraphs[0]
header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
header.add_run("四川麻将系统  ·  数据库设计说明").font.color.rgb = RGBColor(87, 112, 99)
footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
footer.add_run("第 ")
field = OxmlElement("w:fldSimple")
field.set(qn("w:instr"), "PAGE")
footer._p.append(field)
footer.add_run(" 页")

lines = SOURCE.read_text(encoding="utf-8").splitlines()
index = 0
while index < len(lines):
    value = lines[index].strip()
    if not value:
        index += 1
        continue
    if value.startswith("|"):
        group = []
        while index < len(lines) and lines[index].strip().startswith("|"):
            group.append(lines[index])
            index += 1
        table(document, group)
        continue
    image_match = re.fullmatch(r"!\[([^\]]+)\]\(([^)]+)\)", value)
    if image_match:
        image_path = (SOURCE.parent / image_match.group(2)).resolve()
        paragraph = document.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        paragraph.add_run().add_picture(str(image_path), width=Cm(16))
        caption = document.add_paragraph()
        caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
        caption.add_run(image_match.group(1))
        for run in caption.runs:
            run.font.size = Pt(9)
            run.font.color.rgb = RGBColor(87, 112, 99)
        index += 1
        continue
    if value.startswith("# "):
        paragraph = document.add_paragraph(style="Title")
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        inline(paragraph, value[2:])
    elif value.startswith("## "):
        document.add_heading(value[3:], level=1)
    elif value.startswith("### "):
        document.add_heading(value[4:], level=2)
    elif value.startswith("> "):
        paragraph = document.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        inline(paragraph, value[2:])
        for run in paragraph.runs:
            run.font.color.rgb = RGBColor(104, 124, 109)
    elif re.match(r"^\d+\. ", value):
        paragraph = document.add_paragraph(style="List Number")
        inline(paragraph, re.sub(r"^\d+\. ", "", value))
    elif value.startswith("- "):
        paragraph = document.add_paragraph(style="List Bullet")
        inline(paragraph, value[2:])
    else:
        paragraph = document.add_paragraph()
        paragraph.paragraph_format.first_line_indent = Pt(21)
        inline(paragraph, value)
    index += 1

document.core_properties.title = "四川麻将系统数据库设计说明"
document.core_properties.subject = "数据库原理与当前项目数据库设计"
document.core_properties.keywords = "数据库设计, 四川麻将, uniCloud, JQL"
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
document.save(OUTPUT)
print(OUTPUT)
