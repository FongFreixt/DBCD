"""Build a database-principles focused course report."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "reports" / "四川麻将数据库原理课程设计报告.docx"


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
styles["Normal"].paragraph_format.line_spacing = 1.25
styles["Normal"].paragraph_format.space_after = Pt(6)
set_font(styles["Title"], "黑体", 17, bold=True)
styles["Title"].paragraph_format.space_after = Pt(15)
set_font(styles["Heading 1"], "黑体", 12.5, bold=True)
styles["Heading 1"].paragraph_format.space_before = Pt(11)
styles["Heading 1"].paragraph_format.space_after = Pt(4)
styles["Heading 1"].paragraph_format.keep_with_next = True

title = document.add_paragraph("四川麻将记牌系统数据库原理课程设计报告", style="Title")
title.alignment = WD_ALIGN_PARAGRAPH.CENTER

metadata = document.add_paragraph(style="Normal")
metadata.alignment = WD_ALIGN_PARAGRAPH.CENTER
metadata.paragraph_format.space_after = Pt(17)
metadata.add_run("课程：数据库原理    姓名：________    学号：________    日期：________")

add_section(document, "一 项目背景与数据库需求", [
    "本项目以四川麻将记牌和战绩统计为业务场景，课程设计的重点是把用户、牌局、回合、操作与结算组织为可查询、可校验的数据。系统需要保存完整的对局过程，支持按玩家查询历史战绩，并保证同一回合的计分结果不会被客户端随意修改。客户端采用 uni-app，数据库位于 uniCloud 支付宝云服务空间。",
])

add_section(document, "二 概念结构与数据关系", [
    "概念模型包含用户、玩家、牌局、牌局参与者、回合、操作、手牌、结算和玩家统计等实体。一个用户可创建多个玩家和牌局；一场牌局有四个参与者，可进行多个回合；一个回合产生多条按顺序排列的操作记录，并为各玩家保存手牌及结算结果。牌局参与者集合连接牌局与玩家，同时保存座位和分数，避免把四个玩家写成牌局中的四组重复字段。",
    "实体间通过 game_id、round_id 和 player_id 等标识关联。牌局、回合与操作分开存储，使历史回放能够依据操作顺序重建过程，也使结算与统计可以独立查询。用户设置单独存放，不与核心对局数据混杂。",
])

add_section(document, "三 逻辑结构与完整性约束", [
    "项目采用文档型集合实现上述逻辑结构。mahjong_games 保存牌局状态、底分和参与者标识；mahjong_game_players 保存牌局与玩家的对应关系及座位；mahjong_rounds 保存庄家、定缺与回合状态；mahjong_actions 保存操作类型、序号、牌张及撤销标记；mahjong_hands 保存当前手牌快照；mahjong_settlements 保存番数、倍数、杠分及最终分。mahjong_player_stats 保存累计局数、胜场和总分等统计值。",
    "数据库 Schema 规定字段类型、必填项和关联字段。唯一索引约束同一牌局的玩家和座位不能重复、同一回合的操作序号不能重复、同一回合每名玩家只能有一份手牌快照和一份结算记录。结算集合要求 auto_score、final_score、total_fan 和 multiplier 等字段；最终分由服务端计算，不提供人工调整字段。",
])

add_section(document, "四 查询处理与索引设计", [
    "应用通过 JQL 和云对象访问云数据库。典型查询包括按用户获取牌局列表、按牌局读取回合、按回合序号读取操作流水，以及按玩家读取战绩。查询条件优先使用 owner_id、game_id、round_id 等标识，避免无范围地扫描全部集合。",
    "索引与查询路径相匹配：牌局集合按 owner_id、status、created_at 建立组合索引，便于查看某用户不同状态的牌局；操作集合对 round_id 与 sequence 建立唯一组合索引，支持有序回放；结算集合对 round_id 与 player_id 建立唯一组合索引，防止重复结算。这体现了索引提高检索效率、唯一索引维护实体完整性的作用。",
])

add_section(document, "五 事务 一致性与权限", [
    "创建牌局、记录操作和确认结算属于关键写入，由云对象统一校验身份及业务规则。结算时需同时写入结算记录、更新玩家统计和回合状态；云端使用事务提交这些相关修改，发生异常时回滚，以免出现“已有结算但统计未更新”的不一致状态。回合版本号与请求标识用于识别并发或重复操作。",
    "Schema 权限限制普通客户端直接创建、修改或删除结算记录；读取权限按记录归属用户或牌局参与者判断。云对象从登录令牌获取用户身份，而不是信任客户端传入的 owner_id。邀请码只在服务端校验，数据库保存邀请码哈希而非明文，减少凭据泄露风险。",
])

add_section(document, "六 总结", [
    "该设计把数据库课程中的实体关系、模式约束、索引、查询、事务和权限控制落到实际业务中。系统不仅保存最终得分，还保存产生得分的回合与操作依据，便于追溯和统计。智能出牌推荐仅作为后续研究设想：利用历史牌局数据分析不同出牌选择的结果；本报告不涉及具体实现。后续可在真实云空间中结合测试数据，进一步验证查询性能、并发结算及异常回滚。",
])

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
document.save(OUTPUT)
print(OUTPUT)
