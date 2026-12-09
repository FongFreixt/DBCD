"""Draw a Chen-notation conceptual ER diagram for the historical game model."""

from html import escape
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/reports/figures/er-chen-history.svg"
OUT.parent.mkdir(parents=True, exist_ok=True)

parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1180" viewBox="0 0 1800 1180" role="img" aria-label="四川麻将历史牌局 Chen 记法 ER 图">',
    '<rect width="1800" height="1180" fill="#FAFCF9"/>',
]


def label(x, y, value, size=21, color="#264437", bold=False, underline=False):
    weight = "700" if bold else "400"
    decoration = ";text-decoration:underline" if underline else ""
    parts.append(f'<text x="{x}" y="{y}" text-anchor="middle" style="font:{weight} {size}px Microsoft YaHei,sans-serif;fill:{color}{decoration}">{escape(value)}</text>')


def line(x1, y1, x2, y2, dashed=False):
    dash = ";stroke-dasharray:8 7" if dashed else ""
    parts.append(f'<path d="M {x1} {y1} L {x2} {y2}" style="fill:none;stroke:#688E75;stroke-width:2.5{dash}"/>')


def entity(cx, cy, title, collection):
    x, y = cx - 102, cy - 45
    parts.append(f'<rect x="{x}" y="{y}" width="204" height="90" fill="#E4F0E6" stroke="#235D42" stroke-width="3"/>')
    label(cx, cy - 2, title, 24, "#174B34", True)
    label(cx, cy + 27, collection, 15, "#607969")


def relation(cx, cy, title, collection=""):
    parts.append(f'<polygon points="{cx},{cy-48} {cx+79},{cy} {cx},{cy+48} {cx-79},{cy}" fill="#FFF3DC" stroke="#A47635" stroke-width="3"/>')
    label(cx, cy + 4, title, 22, "#704C20", True)
    if collection:
        label(cx, cy + 71, collection, 15, "#8D6E43")


def attribute(cx, cy, value, key=False, rx=75):
    parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="33" fill="#FFFFFF" stroke="#8BAE97" stroke-width="2.5"/>')
    label(cx, cy + 7, value, 19, "#315747", key, key)
    if key:
        parts.append(f'<path d="M {cx-20} {cy+12} H {cx+20}" style="fill:none;stroke:#315747;stroke-width:1.5"/>')


label(900, 63, "四川麻将系统 · 历史牌局概念 ER 图", 38, "#173F30", True)
parts.append('<path d="M 65 90 H 1735" style="fill:none;stroke:#A6C2AD;stroke-width:2"/>')
label(900, 126, "Chen 记法：矩形＝实体  菱形＝联系  椭圆＝属性  1 / M / N＝基数", 18, "#5D7665")

# Top row: user ownership, game participation, and game rounds.
line(260, 354, 337, 354)
line(493, 354, 558, 354)
line(762, 354, 837, 354)
line(993, 354, 1058, 354)
line(1262, 354, 1337, 354)
line(1493, 354, 1558, 354)
for x, v in [(296, "1"), (531, "N"), (798, "M"), (1026, "N"), (1297, "1"), (1531, "N")]:
    label(x, 338, v, 20, "#8B5B2C", True)

# Representative attributes come from the deployed Schema field names.
top_attributes = {
    158: ("_id", "username", "mobile", "password"),
    660: ("_id", "owner_id", "nickname", "avatar_url"),
    1160: ("_id", "owner_id", "base_score", "status"),
    1660: ("_id", "game_id", "status", "version"),
}
for cx, (first, second, third, fourth) in top_attributes.items():
    line(cx - 62, 309, cx - 72, 203)
    line(cx + 62, 309, cx + 72, 203)
    line(cx - 35, 309, cx - 72, 288)
    line(cx + 35, 309, cx + 72, 288)
    attribute(cx - 72, 170, first, key=True, rx=64)
    attribute(cx + 72, 170, second, rx=64)
    attribute(cx - 72, 255, third, rx=64)
    attribute(cx + 72, 255, fourth, rx=64)
line(915, 402, 915, 471)
attribute(915, 507, "座位 seat")
line(875, 386, 730, 487)
line(955, 386, 1100, 487)
attribute(730, 520, "initial_score", rx=92)
attribute(1100, 520, "final_score", rx=92)

# Each lower relationship is connected directly to the round entity.
for rx in (970, 1300, 1660):
    line(1660, 399, rx, 599)
    line(rx, 695, rx, 770)
    label(rx - 26, 718, "N", 20, "#8B5B2C", True)
label(1609, 445, "1", 20, "#8B5B2C", True)
label(1463, 484, "1", 20, "#8B5B2C", True)
label(1691, 478, "1", 20, "#8B5B2C", True)

bottom_attributes = {
    970: ("_id", "round_id", "sequence"),
    1300: ("_id", "round_id", "tiles"),
    1660: ("_id", "round_id", "final_score"),
}
for cx, (first, second, third) in bottom_attributes.items():
    line(cx - 55, 860, cx - 64, 899)
    line(cx + 55, 860, cx + 64, 899)
    line(cx, 860, cx, 977)
    attribute(cx - 64, 932, first, key=True, rx=60)
    attribute(cx + 64, 932, second, rx=60)
    attribute(cx, 1010, third, rx=75)

# Draw shapes last so connection lines never cover the entity labels.
entity(158, 354, "用户", "uni-id-users")
relation(415, 354, "拥有")
entity(660, 354, "玩家档案", "mahjong_players")
relation(915, 354, "参与", "mahjong_game_players")
entity(1160, 354, "历史牌局", "mahjong_games")
relation(1415, 354, "包含")
entity(1660, 354, "回合", "mahjong_rounds")
relation(970, 647, "记录")
relation(1300, 647, "保存")
relation(1660, 647, "产生")
entity(970, 815, "操作", "mahjong_actions")
entity(1300, 815, "手牌快照", "mahjong_hands")
entity(1660, 815, "结算", "mahjong_settlements")

parts.append('<rect x="60" y="1100" width="1680" height="55" rx="10" fill="#EEF5EF"/>')
label(897, 1133, "“参与”是 M:N 联系，落库为 mahjong_game_players；椭圆为代表属性，统计缓存属于派生数据。", 17, "#5B6F60")
parts.append('</svg>')

OUT.write_text('\n'.join(parts), encoding='utf-8')
print(OUT)


# A separate conceptual diagram keeps live-room collections from being
# mistaken for historical game records.
parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="850" viewBox="0 0 1600 850" role="img" aria-label="四川麻将联机房间 Chen 记法 ER 图">',
    '<rect width="1600" height="850" fill="#FAFCF9"/>',
]
label(800, 62, "四川麻将系统 · 联机房间概念 ER 图", 36, "#173F30", True)
parts.append('<path d="M 55 91 H 1545" style="fill:none;stroke:#A6C2AD;stroke-width:2"/>')
label(800, 122, "业务联系以菱形表示；房间 Schema 未声明数据库 foreignKey", 18, "#5D7665")

# User creates and joins rooms; a room owns one event-stream document.
for x1, x2 in ((292, 397), (553, 688), (892, 997), (1153, 1288)):
    line(x1, 360, x2, 360)
for x, value in ((341, "1"), (621, "N"), (946, "1"), (1215, "0..1")):
    label(x, 343, value, 20, "#8B5B2C", True)

room_top = {
    190: ("_id", "username", "mobile", "password"),
    790: ("_id", "hostUid", "baseScore", "lastActiveAt"),
}
for cx, fields in room_top.items():
    for ox, oy in ((-72, 205), (72, 205), (-72, 280), (72, 280)):
        line(cx + (55 if ox > 0 else -55), 315, cx + ox, oy + 32)
    for i, (ox, oy) in enumerate(((-72, 205), (72, 205), (-72, 280), (72, 280))):
        attribute(cx + ox, oy, fields[i], key=i == 0, rx=67)

line(1390, 315, 1390, 258)
attribute(1390, 225, "_id", key=True)
line(1390, 405, 1390, 457)
attribute(1390, 490, "events[]", rx=84)

# The membership diamond maps to mahjong_room_members and carries seat.
line(190, 405, 411, 616)
line(790, 405, 569, 616)
label(278, 464, "M", 20, "#8B5B2C", True)
label(703, 464, "N（最多四座）", 19, "#8B5B2C", True)
line(490, 664, 490, 701)
attribute(490, 734, "seat")

entity(190, 360, "用户", "uni-id-users")
relation(475, 360, "创建")
entity(790, 360, "联机房间", "mahjong_rooms")
relation(1075, 360, "记录")
entity(1390, 360, "房间事件", "mahjong_room_events")
relation(490, 616, "入座", "mahjong_room_members")

parts.append('<rect x="55" y="793" width="1490" height="40" rx="9" fill="#EEF5EF"/>')
label(800, 819, "房间成员是用户与房间的关联集合；操作限流 mahjong_room_limits 为辅助数据，未画入主关系链。", 16, "#5B6F60")
parts.append('</svg>')
room_out = OUT.with_name('er-chen-room.svg')
room_out.write_text('\n'.join(parts), encoding='utf-8')
print(room_out)
