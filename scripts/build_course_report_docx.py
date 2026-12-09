"""Build the printable short course-design report."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "reports" / "四川麻将记牌与战绩统计系统课程设计报告.docx"


def set_font(style, family, size, bold=False):
    style.font.name = family
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.color.rgb = RGBColor(0, 0, 0)
    style.element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), family)


def add_section(document, heading, paragraphs):
    document.add_paragraph(heading, style="Heading 1")
    for body in paragraphs:
        paragraph = document.add_paragraph(body, style="Normal")
        paragraph.paragraph_format.first_line_indent = Pt(22)


document = Document()
section = document.sections[0]
section.page_width = Inches(8.5)
section.page_height = Inches(11)
section.top_margin = Inches(0.78)
section.bottom_margin = Inches(0.78)
section.left_margin = Inches(0.82)
section.right_margin = Inches(0.82)

styles = document.styles
set_font(styles["Normal"], "宋体", 11)
styles["Normal"].paragraph_format.line_spacing = 1.3
styles["Normal"].paragraph_format.space_after = Pt(6)
set_font(styles["Title"], "黑体", 17, bold=True)
styles["Title"].paragraph_format.space_after = Pt(15)
set_font(styles["Heading 1"], "黑体", 12.5, bold=True)
styles["Heading 1"].paragraph_format.space_before = Pt(11)
styles["Heading 1"].paragraph_format.space_after = Pt(4)
styles["Heading 1"].paragraph_format.keep_with_next = True

title = document.add_paragraph("四川麻将记牌与战绩统计系统课程设计报告", style="Title")
title.alignment = WD_ALIGN_PARAGRAPH.CENTER

metadata = document.add_paragraph(style="Normal")
metadata.alignment = WD_ALIGN_PARAGRAPH.CENTER
metadata.paragraph_format.space_after = Pt(17)
metadata.add_run("课程：数据库原理    姓名：________    学号：________    日期：________")

add_section(document, "一、项目简介", [
    "本课程设计开发了一款四川麻将记牌与战绩统计应用，用于记录四人牌局、辅助出牌并自动计算得分。项目采用川麻“血战到底”玩法：必须缺一门，不能吃牌；一家胡牌后对局继续，直到三家胡牌或牌墙摸完。计分按本项目约定的不封顶规则执行。"
])

add_section(document, "二、开发技术", [
    "客户端使用 HBuilderX、uni-app 和 Vue 3 开发；云端使用 uniCloud 支付宝云服务空间。数据库保存用户、玩家、牌局、操作、结算和统计等数据。普通数据查询使用 JQL，创建牌局和结算等关键操作由云对象处理，避免客户端直接修改最终分数。"
])

add_section(document, "三、主要功能", [
    "系统提供邀请码登录和首次设置玩家名称的流程，并保留手机号验证码登录入口。用户可以创建四人牌局，记录手牌、出牌及碰杠胡等操作，查看本地出牌建议、历史牌局和战绩统计。",
    "结算时，系统根据牌型、根数和附加番计算总番数，再按“底分乘以 2 的（总番数减 1）次方”计算胡牌分；杠分单独结算。系统不提供人工调整最终分数的入口。",
    "此外，应用提供一人对三位电脑玩家的本地练习模式，电脑席位自动填充。人机战绩与真人牌局统计分开保存，不会混入云端真人战绩。"
])

add_section(document, "四、数据库设计", [
    "数据库主要包含用户表、玩家表、牌局表、牌局玩家关联表、操作流水表、手牌快照表、结算表和统计表。牌局与玩家通过关联表形成四人对局；一场牌局可包含多轮记录和多条操作。通过用户身份校验和数据库权限规则，限制不同用户访问彼此的数据。"
])

add_section(document, "五、测试与总结", [
    "项目已进行规则计算、身份校验、数据隔离和人机对局等自动化测试，并完成 App 编译。真实短信发送、支付宝云空间部署及手机端完整联调仍需在实际环境中验收。",
    "本设计将数据库中的牌局记录、操作流水和统计结果联系起来，实现了从数据录入到自动结算的基本流程。当前在线 AI 推荐只保留接口，“血流成河”玩法留作后续扩展；本地人机战绩暂不支持跨设备同步。"
])

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
document.save(OUTPUT)
print(OUTPUT)
