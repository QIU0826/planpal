"""
PlanPal PPT Builder — Unified dark theme, 13 slides, consistent design system.
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt, Emu, Cm
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR_TYPE
from pptx.oxml.ns import qn
import copy

# ============================================================
# DESIGN SYSTEM CONSTANTS
# ============================================================
BG_DARK       = RGBColor(0x0F, 0x19, 0x23)
CARD_BG       = RGBColor(0x1A, 0x2D, 0x3D)
YELLOW        = RGBColor(0xFF, 0xD1, 0x00)
GREEN         = RGBColor(0x26, 0xD9, 0xB4)
RED           = RGBColor(0xFF, 0x6B, 0x6B)
WHITE         = RGBColor(0xFF, 0xFF, 0xFF)
GRAY          = RGBColor(0x88, 0x99, 0xAA)
CARD_BORDER   = RGBColor(0x2A, 0x3D, 0x4D)
DARKER_CARD   = RGBColor(0x14, 0x24, 0x33)

FONT_HEADING  = 'Microsoft YaHei'
FONT_BODY     = 'Microsoft YaHei'

SLIDE_W = Inches(10)
SLIDE_H = Inches(5.625)

IMAGES_DIR = r'C:\Users\Administrator\weekend-planner\ppt_extracted'

# ============================================================
# HELPER FUNCTIONS
# ============================================================

def set_slide_bg(slide, color=BG_DARK):
    """Set solid dark background for a slide."""
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color

def add_rect(slide, left, top, width, height, fill_color=CARD_BG,
             border_color=None, corner_radius=None):
    """Add a rectangle shape. Use rounded rectangle if corner_radius specified."""
    if corner_radius:
        shape = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
        # Adjust corner rounding via XML
        sp = shape._element
        prstGeom = sp.find(qn('a:prstGeom'), sp.nsmap) or sp.find('.//' + qn('a:prstGeom'))
        if prstGeom is None:
            # search deeper
            for elem in sp.iter():
                if 'prstGeom' in elem.tag:
                    prstGeom = elem
                    break
    else:
        shape = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, left, top, width, height)

    shape.fill.solid()
    shape.fill.fore_color.rgb = fill_color
    if border_color:
        shape.line.color.rgb = border_color
        shape.line.width = Pt(1)
    else:
        shape.line.fill.background()
    return shape

def add_text_box(slide, left, top, width, height, text, font_size=Pt(14),
                 font_color=WHITE, font_name=FONT_BODY, bold=False,
                 alignment=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    """Add a text box with single text run."""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    txBox.text_frame.word_wrap = True
    tf = txBox.text_frame
    tf.auto_size = None
    p = tf.paragraphs[0]
    p.alignment = alignment
    run = p.add_run()
    run.text = text
    run.font.size = font_size
    run.font.color.rgb = font_color
    run.font.name = font_name
    run.font.bold = bold
    # Set East Asian font
    rPr = run._r.get_or_add_rPr()
    rPr.set(qn('a:ea'), 'Microsoft YaHei')
    return txBox

def add_multiline_box(slide, left, top, width, height, lines,
                      font_size=Pt(12), font_color=WHITE, font_name=FONT_BODY,
                      bold_first=True, alignment=PP_ALIGN.LEFT):
    """Add a text box with multiple paragraphs."""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    txBox.text_frame.word_wrap = True
    tf = txBox.text_frame
    tf.auto_size = None

    for i, (text, is_bold) in enumerate(lines):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.alignment = alignment
        run = p.add_run()
        run.text = text
        run.font.size = font_size
        run.font.color.rgb = font_color
        run.font.name = font_name
        run.font.bold = is_bold if bold_first else False
        rPr = run._r.get_or_add_rPr()
        rPr.set(qn('a:ea'), 'Microsoft YaHei')
    return txBox

def add_section_label(slide, text, left=Inches(0.6), top=Inches(0.25)):
    """Add the small PART X section label at top-left."""
    add_text_box(slide, left, top, Inches(5), Inches(0.35),
                 text, font_size=Pt(9), font_color=GRAY, bold=True)

def add_title(slide, text, left=Inches(0.6), top=Inches(0.65),
              width=Inches(8.8), font_size=Pt(28), color=WHITE):
    """Add main slide title."""
    add_text_box(slide, left, top, width, Inches(0.6),
                 text, font_size=font_size, font_color=color, bold=True,
                 font_name=FONT_HEADING)

def add_bottom_bar(slide, text=None):
    """Add a thin accent line at the bottom."""
    line = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.6), Inches(5.15), Inches(8.8), Pt(2))
    line.fill.solid()
    line.fill.fore_color.rgb = YELLOW
    line.line.fill.background()
    if text:
        add_text_box(slide, Inches(0.6), Inches(5.25), Inches(8.8), Inches(0.3),
                     text, font_size=Pt(7), font_color=GRAY)

def add_card(slide, left, top, width, height, icon_text, title, desc,
             title_size=Pt(12), desc_size=Pt(9), icon_is_emoji=False):
    """Add a standard card with icon, title, description."""
    # Card background
    card = add_rect(slide, left, top, width, height, fill_color=CARD_BG,
                    border_color=CARD_BORDER)

    # Icon circle
    circle_size = Inches(0.35)
    circle = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, left + Inches(0.12), top + Inches(0.12),
        circle_size, circle_size)
    circle.fill.solid()
    circle.fill.fore_color.rgb = YELLOW
    circle.line.fill.background()
    # Icon text
    tf = circle.text_frame
    tf.word_wrap = False
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = icon_text
    run.font.size = Pt(11)
    run.font.color.rgb = BG_DARK
    run.font.bold = True
    run.font.name = FONT_BODY

    # Title
    add_text_box(slide, left + Inches(0.58), top + Inches(0.1),
                 width - Inches(0.7), Inches(0.3),
                 title, font_size=title_size, font_color=WHITE, bold=True)

    # Description
    add_text_box(slide, left + Inches(0.15), top + Inches(0.55),
                 width - Inches(0.3), height - Inches(0.65),
                 desc, font_size=desc_size, font_color=GRAY)

def add_step_flow(slide, steps, left, top, width, step_height=Inches(1.2),
                  step_width=None, step_color=YELLOW, line_color=GRAY):
    """Add a horizontal step flow with circles and connecting lines."""
    n = len(steps)
    if step_width is None:
        step_width = width / n
    circle_r = Inches(0.2)
    y_center = top + Inches(0.2)

    for i, (num, label) in enumerate(steps):
        x = left + step_width * i + step_width / 2

        # Connecting line (except first)
        if i > 0:
            conn = slide.shapes.add_connector(
                MSO_CONNECTOR_TYPE.STRAIGHT,
                left + step_width * (i-1) + step_width/2 + circle_r, y_center,
                x - circle_r, y_center)
            conn.line.color.rgb = line_color
            conn.line.width = Pt(1.5)

        # Circle
        circle = slide.shapes.add_shape(
            MSO_SHAPE.OVAL, x - circle_r, y_center - circle_r,
            circle_r * 2, circle_r * 2)
        circle.fill.solid()
        circle.fill.fore_color.rgb = step_color
        circle.line.fill.background()
        tf = circle.text_frame
        p = tf.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        run = p.add_run()
        run.text = str(num)
        run.font.size = Pt(9)
        run.font.color.rgb = BG_DARK
        run.font.bold = True

        # Label below
        add_text_box(slide, x - step_width/2 + Inches(0.05), y_center + Inches(0.3),
                     step_width - Inches(0.1), Inches(0.5),
                     label, font_size=Pt(8), font_color=GRAY,
                     alignment=PP_ALIGN.CENTER)

def embed_image(slide, image_filename, left, top, width, height=None):
    """Embed an image from the extracted directory."""
    path = os.path.join(IMAGES_DIR, image_filename)
    if os.path.exists(path):
        if height:
            return slide.shapes.add_picture(path, left, top, width, height)
        else:
            return slide.shapes.add_picture(path, left, top, width)
    return None

def add_tag(slide, text, left, top, color=YELLOW, font_size=Pt(8),
            font_color=None):
    """Add a small tag/pill."""
    if font_color is None:
        font_color = BG_DARK
    w = Inches(len(text) * 0.08 + 0.3)
    h = Inches(0.22)
    tag = add_rect(slide, left, top, w, h, fill_color=color)
    add_text_box(slide, left + Inches(0.05), top + Inches(0.02), w - Inches(0.1), h,
                 text, font_size=font_size, font_color=font_color, bold=True,
                 alignment=PP_ALIGN.CENTER)
    return tag

def add_agent_card(slide, left, top, width, height, name, desc,
                   accent_color=YELLOW):
    """Add an agent card (used in architecture slide)."""
    card = add_rect(slide, left, top, width, height, fill_color=CARD_BG,
                    border_color=accent_color)
    # Top accent bar
    bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, left, top, width, Pt(3))
    bar.fill.solid()
    bar.fill.fore_color.rgb = accent_color
    bar.line.fill.background()

    add_text_box(slide, left + Inches(0.12), top + Inches(0.2),
                 width - Inches(0.24), Inches(0.3),
                 name, font_size=Pt(12), font_color=WHITE, bold=True,
                 alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left + Inches(0.12), top + Inches(0.55),
                 width - Inches(0.24), Inches(0.3),
                 desc, font_size=Pt(8), font_color=GRAY,
                 alignment=PP_ALIGN.CENTER)


# ============================================================
# BUILD PRESENTATION
# ============================================================
prs = Presentation()
prs.slide_width = SLIDE_W
prs.slide_height = SLIDE_H

# Use blank layout
blank_layout = prs.slide_layouts[6]  # blank

# ============================================================
# SLIDE 1: COVER
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)

# Decorative shapes
circle = slide.shapes.add_shape(
    MSO_SHAPE.OVAL, Inches(5.5), Inches(-1), Inches(6), Inches(7))
circle.fill.solid()
circle.fill.fore_color.rgb = RGBColor(0x14, 0x20, 0x2E)
circle.line.fill.background()

circle2 = slide.shapes.add_shape(
    MSO_SHAPE.OVAL, Inches(7), Inches(3.5), Inches(3.5), Inches(3))
circle2.fill.solid()
circle2.fill.fore_color.rgb = RGBColor(0x18, 0x28, 0x38)
circle2.line.fill.background()

# Main title
add_text_box(slide, Inches(0.8), Inches(0.8), Inches(6), Inches(0.8),
             'PlanPal', font_size=Pt(52), bold=True, font_color=WHITE,
             font_name=FONT_HEADING)

# Subtitle
add_text_box(slide, Inches(0.8), Inches(1.6), Inches(6), Inches(0.4),
             '从规划到预订，端到端的周末活动执行 Agent',
             font_size=Pt(16), font_color=GRAY)

# Big tagline
add_text_box(slide, Inches(0.8), Inches(2.2), Inches(6), Inches(1.0),
             '你的周末，\n一句话搞定',
             font_size=Pt(38), bold=True, font_color=WHITE,
             font_name=FONT_HEADING)

# Yellow accent line
line = slide.shapes.add_shape(
    MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(3.2), Inches(1.5), Pt(3))
line.fill.solid()
line.fill.fore_color.rgb = YELLOW
line.line.fill.background()

# Badge tags
add_tag(slide, '2026 美团AI黑客松', Inches(0.8), Inches(3.5), color=YELLOW)
add_tag(slide, 'AI × 生活服务', Inches(2.6), Inches(3.5),
        color=RGBColor(0x2A, 0x3D, 0x4D), font_color=WHITE)

# Right side: mini Meituan-style cards (clean geometric)
for i, (label, rating, status, y_off) in enumerate([
    ('greatefood', '9.3', '营业中', 1.0),
    ('where beer', '9.7', '排队中', 2.2),
    ('supermarket', '9.2', '装修中', 3.4),
]):
    card = add_rect(slide, Inches(6.2), Inches(y_off), Inches(2.5), Inches(0.8),
                    fill_color=CARD_BG, border_color=CARD_BORDER)
    # Star icon area
    star = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, Inches(6.4), Inches(y_off + 0.15), Inches(0.18), Inches(0.18))
    star.fill.solid()
    star.fill.fore_color.rgb = YELLOW
    star.line.fill.background()

    add_text_box(slide, Inches(6.65), Inches(y_off + 0.08), Inches(1.3), Inches(0.25),
                 label, font_size=Pt(11), font_color=WHITE, bold=True)
    add_text_box(slide, Inches(7.6), Inches(y_off + 0.08), Inches(0.5), Inches(0.25),
                 rating, font_size=Pt(11), font_color=YELLOW, bold=True)
    add_text_box(slide, Inches(8.1), Inches(y_off + 0.08), Inches(0.6), Inches(0.25),
                 rating, font_size=Pt(11), font_color=YELLOW, bold=True)
    add_text_box(slide, Inches(6.65), Inches(y_off + 0.38), Inches(2.0), Inches(0.25),
                 status, font_size=Pt(8), font_color=GRAY)

# Bottom bar
add_text_box(slide, Inches(0.8), Inches(4.9), Inches(8), Inches(0.25),
             '2026 美团AI黑客松 · 赛道06 本地探索：周末闲时活动规划',
             font_size=Pt(7), font_color=GRAY)

# ============================================================
# SLIDE 2: PAIN POINTS
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 1 · 产品定位与痛点')
add_title(slide, '周末想出去玩，有多难？', font_size=Pt(26))

pain_points = [
    ('01', '懒得一个个搜', '想去玩，但懒得\n一个个搜攻略'),
    ('02', '众口难调', '要照顾老婆孩子\n爸妈的不同需求'),
    ('03', '攻略不会串', '搜了一堆攻略，\n不知道怎么串起来'),
    ('04', 'App来回切', '订餐厅、买门票\n要打开四五个App'),
    ('05', '满座白忙活', '餐厅满了\n又得从头找'),
    ('06', '天气说变就变', '出门前发现下雨，\n计划全泡汤'),
]

card_w = Inches(2.7)
card_h = Inches(1.5)
start_x = Inches(0.6)
start_y = Inches(1.5)
gap_x = Inches(0.15)
gap_y = Inches(0.15)

for i, (num, title, desc) in enumerate(pain_points):
    col = i % 3
    row = i // 3
    x = start_x + col * (card_w + gap_x)
    y = start_y + row * (card_h + gap_y)

    # Card
    card = add_rect(slide, x, y, card_w, card_h,
                    fill_color=CARD_BG, border_color=CARD_BORDER)

    # Number
    num_circle = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + Inches(0.1), y + Inches(0.1),
        Inches(0.32), Inches(0.32))
    num_circle.fill.solid()
    num_circle.fill.fore_color.rgb = RED
    num_circle.line.fill.background()
    tf = num_circle.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = num
    run.font.size = Pt(11)
    run.font.color.rgb = WHITE
    run.font.bold = True

    # Title
    add_text_box(slide, x + Inches(0.5), y + Inches(0.1), Inches(2.1), Inches(0.3),
                 title, font_size=Pt(13), font_color=WHITE, bold=True)
    # Description
    add_text_box(slide, x + Inches(0.15), y + Inches(0.55), Inches(2.4), Inches(0.75),
                 desc, font_size=Pt(10), font_color=GRAY)

add_bottom_bar(slide)

# ============================================================
# SLIDE 3: WHAT IS PLANPAL
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 1 · 产品定位与痛点')
add_title(slide, 'PlanPal 是什么？', font_size=Pt(26))

# "Not X" / "Is Y" row
not_labels = [
    ('不是 POI 搜索工具', RED, '❌'),
    ('不是聊天机器人', RED, '❌'),
    ('是端到端执行 Agent', GREEN, '✅'),
]
for i, (label, color, icon) in enumerate(not_labels):
    x = Inches(0.6 + i * 3.0)
    add_text_box(slide, x, Inches(1.3), Inches(2.8), Inches(0.35),
                 f'{icon}  {label}', font_size=Pt(13), font_color=color, bold=True)

# 5-step flow
steps = [
    ('1', '输入\n一句话'),
    ('2', 'AI\n理解意图'),
    ('3', '自动\n规划路线'),
    ('4', '一键\n确认方案'),
    ('5', '全部\n预订完成'),
]

step_w = Inches(1.5)
start_x = Inches(0.6)
y_flow = Inches(2.0)

for i, (num, label) in enumerate(steps):
    x = start_x + i * (step_w + Inches(0.15))

    # Step card
    card = add_rect(slide, x, y_flow, step_w, Inches(1.5),
                    fill_color=CARD_BG, border_color=CARD_BORDER)

    # Number
    num_c = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + step_w/2 - Inches(0.25), y_flow + Inches(0.15),
        Inches(0.5), Inches(0.5))
    num_c.fill.solid()
    num_c.fill.fore_color.rgb = YELLOW
    num_c.line.fill.background()
    tf = num_c.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = num
    run.font.size = Pt(16)
    run.font.color.rgb = BG_DARK
    run.font.bold = True

    # Arrow between steps
    if i < len(steps) - 1:
        arrow = slide.shapes.add_shape(
            MSO_SHAPE.RIGHT_ARROW,
            x + step_w + Inches(0.02), y_flow + Inches(0.65),
            Inches(0.12), Inches(0.2))
        arrow.fill.solid()
        arrow.fill.fore_color.rgb = GRAY
        arrow.line.fill.background()

    # Label
    add_text_box(slide, x + Inches(0.1), y_flow + Inches(0.8),
                 step_w - Inches(0.2), Inches(0.6),
                 label, font_size=Pt(9), font_color=WHITE,
                 alignment=PP_ALIGN.CENTER)

# Bottom summary
add_bottom_bar(slide, '一句话说出想法 → AI 搞定全部')

# ============================================================
# SLIDE 4: 5 DIFFERENTIATORS
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 2 · 核心卖点与用户流程')
add_title(slide, '为什么 PlanPal 不一样？', font_size=Pt(26))

diffs = [
    ('🔄', '执行闭环', '不是"推荐列表"，\n一键确认到全部订完'),
    ('👨‍👩‍👧', '多角色推断', '识别"老婆孩子"，\n自动匹配亲子/拍照/休息'),
    ('🔄', '优雅降级', '满座自动换备选，\n解释理由，不报错'),
    ('🌧️', '天气应急', '检测降雨，\n自动切换室内方案'),
    ('👥', '同伴确认', '方案一键分享，\n对方可圈画反馈'),
]

card_w2 = Inches(1.65)
start_x2 = Inches(0.5)
gap_x2 = Inches(0.12)

for i, (icon, title, desc) in enumerate(diffs):
    x = start_x2 + i * (card_w2 + gap_x2)
    y = Inches(1.4)

    card = add_rect(slide, x, y, card_w2, Inches(2.5),
                    fill_color=CARD_BG, border_color=CARD_BORDER)

    # Icon
    icon_c = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + card_w2/2 - Inches(0.3), y + Inches(0.2),
        Inches(0.6), Inches(0.6))
    icon_c.fill.solid()
    icon_c.fill.fore_color.rgb = YELLOW
    icon_c.line.fill.background()
    tf = icon_c.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = icon
    run.font.size = Pt(18)

    # Title
    add_text_box(slide, x + Inches(0.1), y + Inches(1.0),
                 card_w2 - Inches(0.2), Inches(0.35),
                 title, font_size=Pt(13), font_color=WHITE, bold=True,
                 alignment=PP_ALIGN.CENTER)

    # Description
    add_text_box(slide, x + Inches(0.1), y + Inches(1.4),
                 card_w2 - Inches(0.2), Inches(0.9),
                 desc, font_size=Pt(9), font_color=GRAY,
                 alignment=PP_ALIGN.CENTER)

add_bottom_bar(slide)

# ============================================================
# SLIDE 5: 6-STEP USER JOURNEY
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 2 · 核心卖点与用户流程')
add_title(slide, '从一句话到全部预订，只需 6 步', font_size=Pt(26))

journey_steps = [
    ('01', '自然语言\n输入', '说出你的\n周末想法'),
    ('02', 'PlanPal\n理解', '自动解析人员、\n时间、偏好'),
    ('03', '规划进度', 'SSE实时推送\n搜索+规划过程'),
    ('04', '方案对比', '多方案横滑对比\n对话即可微调'),
    ('05', '确认执行', '两段式确认清单\n风险自动标注'),
    ('06', '自动预订\n+分享', '顺序预订\n一键分享给同伴'),
]

j_card_w = Inches(1.35)
j_start_x = Inches(0.35)
j_gap = Inches(0.06)
j_y = Inches(1.4)

for i, (num, title, desc) in enumerate(journey_steps):
    x = j_start_x + i * (j_card_w + j_gap)

    # Card
    card = add_rect(slide, x, j_y, j_card_w, Inches(2.4),
                    fill_color=CARD_BG, border_color=CARD_BORDER)

    # Number
    num_c = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + j_card_w/2 - Inches(0.2), j_y + Inches(0.1),
        Inches(0.4), Inches(0.4))
    num_c.fill.solid()
    num_c.fill.fore_color.rgb = YELLOW
    num_c.line.fill.background()
    tf = num_c.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = num
    run.font.size = Pt(12)
    run.font.color.rgb = BG_DARK
    run.font.bold = True

    # Arrow
    if i < len(journey_steps) - 1:
        arr = slide.shapes.add_shape(
            MSO_SHAPE.RIGHT_ARROW,
            x + j_card_w, j_y + Inches(0.9),
            Inches(0.08), Inches(0.15))
        arr.fill.solid()
        arr.fill.fore_color.rgb = GRAY
        arr.line.fill.background()

    # Title
    add_text_box(slide, x + Inches(0.08), j_y + Inches(0.6),
                 j_card_w - Inches(0.16), Inches(0.55),
                 title, font_size=Pt(9), font_color=WHITE, bold=True,
                 alignment=PP_ALIGN.CENTER)

    # Description
    add_text_box(slide, x + Inches(0.08), j_y + Inches(1.2),
                 j_card_w - Inches(0.16), Inches(0.9),
                 desc, font_size=Pt(7.5), font_color=GRAY,
                 alignment=PP_ALIGN.CENTER)

add_bottom_bar(slide, '全程 SSE 实时推送，每一步都看得见')

# ============================================================
# SLIDE 6: INPUT → AI UNDERSTANDING
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 2 · 用户流程详情')
add_title(slide, '你说一句话，AI 懂你意思', font_size=Pt(26))

# Left side: capsule inputs
add_text_box(slide, Inches(0.6), Inches(1.3), Inches(2), Inches(0.3),
             '选择场景胶囊', font_size=Pt(12), font_color=YELLOW, bold=True)

capsules = ['亲子放电', '纪念日约会', '朋友聚聚']
for i, cap in enumerate(capsules):
    x = Inches(0.6 + i * 1.35)
    tag_shape = add_rect(slide, x, Inches(1.65), Inches(1.2), Inches(0.35),
                         fill_color=CARD_BG, border_color=YELLOW)
    add_text_box(slide, x + Inches(0.08), Inches(1.68), Inches(1.0), Inches(0.28),
                 cap, font_size=Pt(10), font_color=WHITE, alignment=PP_ALIGN.CENTER)

# Input example
add_text_box(slide, Inches(0.6), Inches(2.2), Inches(2), Inches(0.3),
             '自然语言输入', font_size=Pt(12), font_color=YELLOW, bold=True)

input_card = add_rect(slide, Inches(0.6), Inches(2.55), Inches(4), Inches(0.7),
                      fill_color=CARD_BG, border_color=CARD_BORDER)
add_text_box(slide, Inches(0.8), Inches(2.65), Inches(3.6), Inches(0.5),
             '"周六下午带老婆和5岁娃出去玩，轻松一点"',
             font_size=Pt(14), font_color=WHITE)

# AI extraction result
add_text_box(slide, Inches(0.6), Inches(3.5), Inches(2), Inches(0.3),
             'AI 自动识别 + 智能追问', font_size=Pt(12), font_color=GREEN, bold=True)

extract_card = add_rect(slide, Inches(0.6), Inches(3.85), Inches(4.5), Inches(0.9),
                        fill_color=CARD_BG, border_color=GREEN)
extract_items = '👨‍👩‍👧 家庭三人  ·  🕑 周六14:00  ·  📍 离家10km  ·  🏷️ 亲子标签'
add_text_box(slide, Inches(0.8), Inches(3.95), Inches(4.3), Inches(0.35),
             extract_items, font_size=Pt(12), font_color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(4.3), Inches(4.3), Inches(0.3),
             '💡 智能追问：是否为特殊日子？是否需要准备惊喜？',
             font_size=Pt(10), font_color=GRAY)

# Right side: Embed product screenshot if available
# Try to embed the main UI screenshot
img_path = os.path.join(IMAGES_DIR, 'image16.png')
if os.path.exists(img_path):
    embed_image(slide, 'image16.png', Inches(5.3), Inches(1.3), Inches(4.3))

add_bottom_bar(slide)

# ============================================================
# SLIDE 7: PLANNING → MULTI-PLAN COMPARISON
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 2 · 用户流程详情')
add_title(slide, '看着 AI 做方案，还能货比三家', font_size=Pt(26))

# Left: planning progress
add_text_box(slide, Inches(0.6), Inches(1.3), Inches(4), Inches(0.3),
             '实时规划进度', font_size=Pt(12), font_color=YELLOW, bold=True)

plan_items = [
    ('✓', '搜索POI', GREEN),
    ('✓', '检查可用性', GREEN),
    ('⟳', '计算最优路线', YELLOW),
    ('○', '生成多套方案', GRAY),
]
for i, (icon, text, color) in enumerate(plan_items):
    y = Inches(1.7 + i * 0.36)
    add_text_box(slide, Inches(0.8), y, Inches(3.5), Inches(0.3),
                 f'{icon}  {text}', font_size=Pt(11), font_color=color)

# Right: multi-plan comparison
add_text_box(slide, Inches(5.2), Inches(1.3), Inches(4), Inches(0.3),
             '多方案对比', font_size=Pt(12), font_color=GREEN, bold=True)

plans = [
    ('最佳推荐', '⭐ 综合评分最高', YELLOW),
    ('更实惠', '💰 人均消费更低', GREEN),
    ('更网红', '🔥 打卡热度最高', RED),
]
for i, (name, desc, color) in enumerate(plans):
    y = Inches(1.7 + i * 0.55)
    plan_card = add_rect(slide, Inches(5.2), y, Inches(4.2), Inches(0.45),
                         fill_color=CARD_BG, border_color=color)
    add_text_box(slide, Inches(5.35), y + Inches(0.08), Inches(2), Inches(0.3),
                 name, font_size=Pt(11), font_color=color, bold=True)
    add_text_box(slide, Inches(7.0), y + Inches(0.08), Inches(2.3), Inches(0.3),
                 desc, font_size=Pt(9), font_color=GRAY)

# Chat adjustment
add_text_box(slide, Inches(0.6), Inches(3.4), Inches(4), Inches(0.3),
             '对话微调', font_size=Pt(12), font_color=YELLOW, bold=True)

chat_card = add_rect(slide, Inches(0.6), Inches(3.75), Inches(4), Inches(0.6),
                     fill_color=CARD_BG, border_color=CARD_BORDER)
add_text_box(slide, Inches(0.8), Inches(3.85), Inches(3.6), Inches(0.4),
             '"不想去儿童乐园，换安静一点的"\n→ 方案秒更新，局部替换不动全局',
             font_size=Pt(10), font_color=GRAY)

# Embed screenshot on right
img_path = os.path.join(IMAGES_DIR, 'image20.png')
if os.path.exists(img_path):
    embed_image(slide, 'image20.png', Inches(5.2), Inches(3.4), Inches(4.2))

add_bottom_bar(slide)

# ============================================================
# SLIDE 8: CONFIRM + EXECUTE
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 2 · 用户流程详情')
add_title(slide, '两段式确认，一键自动执行', font_size=Pt(26))

# Two-stage visualization
# Stage 1: Execution checklist
add_text_box(slide, Inches(0.6), Inches(1.3), Inches(4), Inches(0.3),
             '第一阶段：执行清单 + 风险预标注', font_size=Pt(12), font_color=YELLOW, bold=True)

exec_steps = [
    ('1', '预订门票', '🏞️ 亲子乐园 17:00截止入场', GREEN),
    ('2', '预订餐厅', '🍽️ 西贝满座 → 自动替换云海肴', RED),
    ('3', '蛋糕配送', '🎂 定时送达，惊喜准时上线', GREEN),
    ('4', '一键分享', '📋 摘要卡片直达老婆/朋友', GREEN),
]
for i, (num, title, desc, color) in enumerate(exec_steps):
    y = Inches(1.75 + i * 0.6)
    card = add_rect(slide, Inches(0.6), y, Inches(4.5), Inches(0.5),
                    fill_color=CARD_BG, border_color=CARD_BORDER)

    # Step number
    nc = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, Inches(0.75), y + Inches(0.1), Inches(0.3), Inches(0.3))
    nc.fill.solid()
    nc.fill.fore_color.rgb = color
    nc.line.fill.background()
    tf = nc.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = num
    run.font.size = Pt(11)
    run.font.color.rgb = WHITE
    run.font.bold = True

    add_text_box(slide, Inches(1.18), y + Inches(0.08), Inches(1.8), Inches(0.3),
                 title, font_size=Pt(12), font_color=WHITE, bold=True)
    add_text_box(slide, Inches(3.0), y + Inches(0.08), Inches(2.1), Inches(0.3),
                 desc, font_size=Pt(9), font_color=GRAY)

# Stage 2: Cost summary
add_text_box(slide, Inches(5.5), Inches(1.3), Inches(4), Inches(0.3),
             '第二阶段：费用汇总确认', font_size=Pt(12), font_color=YELLOW, bold=True)

cost_card = add_rect(slide, Inches(5.5), Inches(1.75), Inches(3.8), Inches(2.5),
                     fill_color=CARD_BG, border_color=CARD_BORDER)

cost_items = [
    ('🎫 门票', '¥180'),
    ('🍽️ 餐饮', '¥320'),
    ('🎂 配送', '¥89'),
]
for i, (item, price) in enumerate(cost_items):
    y = Inches(2.0 + i * 0.45)
    add_text_box(slide, Inches(5.7), y, Inches(2), Inches(0.3),
                 item, font_size=Pt(13), font_color=WHITE)
    add_text_box(slide, Inches(7.8), y, Inches(1), Inches(0.3),
                 price, font_size=Pt(13), font_color=YELLOW, bold=True,
                 alignment=PP_ALIGN.RIGHT)

# Total
line_sep = slide.shapes.add_shape(
    MSO_SHAPE.RECTANGLE, Inches(5.7), Inches(3.4), Inches(3.4), Pt(1))
line_sep.fill.solid()
line_sep.fill.fore_color.rgb = GRAY
line_sep.line.fill.background()

add_text_box(slide, Inches(5.7), Inches(3.5), Inches(2), Inches(0.3),
             '合计', font_size=Pt(16), font_color=WHITE, bold=True)
add_text_box(slide, Inches(7.8), Inches(3.5), Inches(1), Inches(0.3),
             '¥589', font_size=Pt(16), font_color=YELLOW, bold=True,
             alignment=PP_ALIGN.RIGHT)

# CTA button visual
btn = add_rect(slide, Inches(5.9), Inches(3.85), Inches(3.0), Inches(0.4),
               fill_color=YELLOW)
add_text_box(slide, Inches(5.9), Inches(3.88), Inches(3.0), Inches(0.35),
             '⚡ 一键执行以上全部', font_size=Pt(12), font_color=BG_DARK, bold=True,
             alignment=PP_ALIGN.CENTER)

add_bottom_bar(slide)

# ============================================================
# SLIDE 9: DEMO A — FAMILY
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_tag(slide, 'DEMO A', Inches(0.6), Inches(0.25), color=YELLOW)
add_title(slide, '一家三口的完美周六', font_size=Pt(26))

add_text_box(slide, Inches(0.6), Inches(1.15), Inches(8), Inches(0.3),
             '用户输入："带老婆和5岁娃周六下午出去玩"',
             font_size=Pt(11), font_color=GRAY)

# 4 constraint tags
constraints = [
    ('亲子友好', '👶'),
    ('拍照出片', '📸'),
    ('休息间隔', '☕'),
    ('儿童座椅', '💺'),
]
for i, (label, icon) in enumerate(constraints):
    x = Inches(0.6 + i * 2.2)
    tag = add_rect(slide, x, Inches(1.55), Inches(2.0), Inches(0.35),
                   fill_color=CARD_BG, border_color=YELLOW)
    add_text_box(slide, x + Inches(0.08), Inches(1.57), Inches(1.84), Inches(0.3),
                 f'{icon}  {label}', font_size=Pt(10), font_color=WHITE,
                 alignment=PP_ALIGN.CENTER)

# 3-step timeline
timeline_steps = [
    ('1', '🏞️ 朝阳公园', '含儿童游乐区\n14:00 - 16:00', GREEN),
    ('2', '🍽️ 云海肴', '西贝满座，AI自动替换\n16:30', RED),
    ('3', '🎨 陶然手工坊', '亲子DIY体验\n18:00结束', GREEN),
]

for i, (num, name, desc, color) in enumerate(timeline_steps):
    x = Inches(0.6 + i * 3.05)
    y = Inches(2.2)

    # Timeline card
    card = add_rect(slide, x, y, Inches(2.8), Inches(1.8),
                    fill_color=CARD_BG, border_color=color)

    # Big number
    nc = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + Inches(0.15), y + Inches(0.15),
        Inches(0.5), Inches(0.5))
    nc.fill.solid()
    nc.fill.fore_color.rgb = color
    nc.line.fill.background()
    tf = nc.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = num
    run.font.size = Pt(18)
    run.font.color.rgb = WHITE
    run.font.bold = True

    # Arrow connector
    if i < 2:
        arr = slide.shapes.add_shape(
            MSO_SHAPE.RIGHT_ARROW,
            x + Inches(2.85), y + Inches(0.85),
            Inches(0.15), Inches(0.2))
        arr.fill.solid()
        arr.fill.fore_color.rgb = GRAY
        arr.line.fill.background()

    # Name
    add_text_box(slide, x + Inches(0.8), y + Inches(0.12), Inches(1.9), Inches(0.35),
                 name, font_size=Pt(14), font_color=WHITE, bold=True)
    # Description
    add_text_box(slide, x + Inches(0.2), y + Inches(0.8), Inches(2.4), Inches(0.8),
                 desc, font_size=Pt(10), font_color=GRAY)

# Bottom highlight
highlight = add_rect(slide, Inches(0.6), Inches(4.25), Inches(8.8), Inches(0.55),
                     fill_color=CARD_BG, border_color=YELLOW)
add_text_box(slide, Inches(0.8), Inches(4.32), Inches(8.4), Inches(0.4),
             '💡 满座也不用操心，AI 帮你选好了备胎    ·    总花费 ¥589    ·    一键分享给老婆',
             font_size=Pt(11), font_color=WHITE)

add_bottom_bar(slide)

# ============================================================
# SLIDE 10: DEMO B — FRIENDS + RAIN
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_tag(slide, 'DEMO B', Inches(0.6), Inches(0.25), color=YELLOW)
add_title(slide, '下雨也挡不住哥们喝酒', font_size=Pt(26))

add_text_box(slide, Inches(0.6), Inches(1.15), Inches(8), Inches(0.3),
             '用户输入："4个哥们周六聚一下，想玩竞技类然后喝酒"',
             font_size=Pt(11), font_color=GRAY)

# Left: cancelled outdoor plan
left_x = Inches(0.6)
col_w = Inches(4.2)

add_text_box(slide, left_x, Inches(1.55), col_w, Inches(0.3),
             '室外方案（AI已取消）', font_size=Pt(12), font_color=RED, bold=True)

outdoor_card = add_rect(slide, left_x, Inches(1.9), col_w, Inches(1.5),
                        fill_color=CARD_BG, border_color=RED)
add_text_box(slide, left_x + Inches(0.15), Inches(2.0), col_w - Inches(0.3), Inches(0.3),
             '🥏 户外飞盘  +  🍖 露天烧烤', font_size=Pt(14), font_color=WHITE, bold=True)
add_text_box(slide, left_x + Inches(0.15), Inches(2.4), col_w - Inches(0.3), Inches(0.3),
             '⚡ AI检测到周六有雷阵雨，自动废弃',
             font_size=Pt(10), font_color=RED)

# Weather icon
weather_card = add_rect(slide, left_x + Inches(0.15), Inches(2.75), col_w - Inches(0.3), Inches(0.5),
                        fill_color=DARKER_CARD, border_color=RED)
add_text_box(slide, left_x + Inches(0.3), Inches(2.82), col_w - Inches(0.6), Inches(0.35),
             '⛈️  周六 14:00-18:00 · 雷阵雨 · 降雨概率 85%',
             font_size=Pt(10), font_color=RED)

# Right: AI recommended indoor plan
right_x = Inches(5.2)

add_text_box(slide, right_x, Inches(1.55), col_w, Inches(0.3),
             '室内方案（AI自动推荐）', font_size=Pt(12), font_color=GREEN, bold=True)

indoor_card = add_rect(slide, right_x, Inches(1.9), col_w, Inches(1.5),
                       fill_color=CARD_BG, border_color=GREEN)

indoor_items = [
    ('🔐', '密室逃脱', '竞技对战模式，4人组队'),
    ('🍺', '京A精酿啤酒', '步行仅5分钟'),
]
for i, (icon, name, desc) in enumerate(indoor_items):
    y = Inches(2.05 + i * 0.55)
    add_text_box(slide, right_x + Inches(0.15), y, Inches(3.8), Inches(0.25),
                 f'{icon}  {name}', font_size=Pt(13), font_color=WHITE, bold=True)
    add_text_box(slide, right_x + Inches(0.5), y + Inches(0.28), Inches(3.5), Inches(0.2),
                 desc, font_size=Pt(9), font_color=GRAY)

# Bottom highlight
highlight2 = add_rect(slide, Inches(0.6), Inches(3.7), Inches(8.8), Inches(0.55),
                      fill_color=CARD_BG, border_color=GREEN)
add_text_box(slide, Inches(0.8), Inches(3.77), Inches(8.4), Inches(0.4),
             '⚡ AI 帮你看了天气，比你自己还上心   —   天气自适应是 PlanPal 的核心差异化能力',
             font_size=Pt(11), font_color=WHITE)

add_bottom_bar(slide)

# ============================================================
# SLIDE 11: TECH ARCHITECTURE
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, 'PART 3 · Demo 场景与技术架构')
add_title(slide, '技术架构', font_size=Pt(26))

add_text_box(slide, Inches(0.6), Inches(1.2), Inches(8), Inches(0.3),
             '3+1 Agent 架构', font_size=Pt(18), font_color=YELLOW, bold=True)

# 3 Agent cards
agents = [
    ('Understander', '意图理解', YELLOW),
    ('Planner', '方案规划', GREEN),
    ('Executor', '自动执行', RED),
]
agent_w = Inches(2.7)
agent_h = Inches(1.1)
for i, (name, desc, color) in enumerate(agents):
    x = Inches(0.6 + i * 3.05)
    add_agent_card(slide, x, Inches(1.65), agent_w, agent_h, name, desc, color)

# Adjuster bar
adj_bar = add_rect(slide, Inches(0.6), Inches(2.95), Inches(8.75), Inches(0.45),
                   fill_color=CARD_BG, border_color=YELLOW)
add_text_box(slide, Inches(0.8), Inches(3.0), Inches(8.4), Inches(0.35),
             '↔️  Adjuster 智能微调 — 与三大核心 Agent 双向联动，实时纠错优化',
             font_size=Pt(11), font_color=YELLOW, bold=True)

# 7 tools grid
add_text_box(slide, Inches(0.6), Inches(3.6), Inches(8), Inches(0.3),
             '7 个 Mock 工具', font_size=Pt(14), font_color=WHITE, bold=True)

tools = ['搜索', '可用性', '预订', '路线', '天气', '配送', '分享']
tool_w = Inches(1.1)
for i, tool in enumerate(tools):
    x = Inches(0.6 + i * 1.25)
    tool_card = add_rect(slide, x, Inches(3.95), tool_w, Inches(0.4),
                         fill_color=CARD_BG, border_color=CARD_BORDER)
    add_text_box(slide, x, Inches(4.0), tool_w, Inches(0.3),
                 tool, font_size=Pt(10), font_color=WHITE,
                 alignment=PP_ALIGN.CENTER)

add_bottom_bar(slide, '数据层：101 POI（北京朝阳） · DeepSeek V4 API · SSE 实时推送')

# ============================================================
# SLIDE 12: JUDGING CRITERIA
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)
add_section_label(slide, '评审对照')
add_title(slide, '对照评审标准，我们做了什么', font_size=Pt(26))

criteria = [
    ('创新性', '30%', '多角色隐性推断 + 执行闭环 + 天气自适应\n非传统搜索/推荐模式，而是Agent自主决策', YELLOW),
    ('技术完成度', '35%', '3+1 Agent架构 · SSE实时流 · 7个Mock工具\n完整覆盖"输入→规划→预订→应急"业务链路', GREEN),
    ('业务理解', '35%', '深扎周末出行全链路（规划→预订→应急）\n而非表面POI罗列，解决真实的用户痛点', RED),
]

for i, (dim, weight, desc, color) in enumerate(criteria):
    y = Inches(1.35 + i * 1.2)

    # Card
    card = add_rect(slide, Inches(0.6), y, Inches(8.8), Inches(1.05),
                    fill_color=CARD_BG, border_color=color)

    # Left accent bar
    bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.6), y, Pt(4), Inches(1.05))
    bar.fill.solid()
    bar.fill.fore_color.rgb = color
    bar.line.fill.background()

    # Dimension name
    add_text_box(slide, Inches(0.85), y + Inches(0.12), Inches(2), Inches(0.35),
                 dim, font_size=Pt(20), font_color=color, bold=True)

    # Weight badge
    w_badge = add_rect(slide, Inches(2.5), y + Inches(0.15), Inches(0.8), Inches(0.35),
                       fill_color=color)
    add_text_box(slide, Inches(2.5), y + Inches(0.17), Inches(0.8), Inches(0.32),
                 weight, font_size=Pt(14), font_color=BG_DARK, bold=True,
                 alignment=PP_ALIGN.CENTER)

    # Description
    add_text_box(slide, Inches(3.6), y + Inches(0.12), Inches(5.6), Inches(0.8),
                 desc, font_size=Pt(10), font_color=GRAY)

add_bottom_bar(slide, '从想法到执行，这才是真正的 Agent')

# ============================================================
# SLIDE 13: TEAM + THANKS
# ============================================================
slide = prs.slides.add_slide(blank_layout)
set_slide_bg(slide)

# Team section
add_text_box(slide, Inches(0.6), Inches(0.5), Inches(8), Inches(0.4),
             '团队成员', font_size=Pt(20), font_color=YELLOW, bold=True)

team_members = [
    ('薛达财', '产品设计 + 前端开发'),
    ('梁文豪', '后端架构 + Agent 逻辑'),
]

for i, (name, role) in enumerate(team_members):
    x = Inches(0.6 + i * 4.5)
    y = Inches(1.1)

    member_card = add_rect(slide, x, y, Inches(4.0), Inches(1.3),
                           fill_color=CARD_BG, border_color=CARD_BORDER)

    # Avatar placeholder
    avatar = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, x + Inches(0.2), y + Inches(0.2),
        Inches(0.9), Inches(0.9))
    avatar.fill.solid()
    avatar.fill.fore_color.rgb = YELLOW
    avatar.line.fill.background()
    tf = avatar.text_frame
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = name[0]
    run.font.size = Pt(28)
    run.font.color.rgb = BG_DARK
    run.font.bold = True

    add_text_box(slide, x + Inches(1.3), y + Inches(0.25), Inches(2.5), Inches(0.35),
                 name, font_size=Pt(18), font_color=WHITE, bold=True)
    add_text_box(slide, x + Inches(1.3), y + Inches(0.65), Inches(2.5), Inches(0.3),
                 role, font_size=Pt(11), font_color=GRAY)

# Big thanks
add_text_box(slide, Inches(0.6), Inches(2.8), Inches(8.8), Inches(1.0),
             '谢谢！', font_size=Pt(56), font_color=WHITE, bold=True,
             alignment=PP_ALIGN.CENTER)

# Tagline
add_text_box(slide, Inches(0.6), Inches(3.8), Inches(8.8), Inches(0.4),
             '从想法到执行，这才是真正的 Agent',
             font_size=Pt(12), font_color=GRAY, alignment=PP_ALIGN.CENTER)

# Yellow accent line
line_final = slide.shapes.add_shape(
    MSO_SHAPE.RECTANGLE, Inches(4.3), Inches(4.2), Inches(1.4), Pt(3))
line_final.fill.solid()
line_final.fill.fore_color.rgb = YELLOW
line_final.line.fill.background()

add_bottom_bar(slide, '2026 美团AI黑客松 · 赛道06 本地探索：周末闲时活动规划')


# ============================================================
# SAVE
# ============================================================
output_path = r'C:\Users\Administrator\weekend-planner\美团.pptx'
prs.save(output_path)
print(f'Saved: {output_path}')
print(f'Slides: {len(prs.slides)}')
