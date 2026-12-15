from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
import copy

SRC = r"C:\Users\User\Downloads\cip_spark_pitch_template.pptx"
OUT = r"C:\Users\User\Downloads\Relay_CIP_SPARK_Pitch.pptx"

INK = RGBColor(0x0E, 0x2A, 0x2A)
DARK = RGBColor(0x0A, 0x20, 0x1D)
MINT = RGBColor(0x35, 0xC0, 0x8E)
MINT_SOFT = RGBColor(0xE8, 0xF6, 0xF0)
PAPER = RGBColor(0xF7, 0xF8, 0xF5)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
LINE = RGBColor(0xD9, 0xE2, 0xDD)
MUTED = RGBColor(0x5E, 0x70, 0x6B)
SAND = RGBColor(0xF2, 0xE6, 0xD2)
RED = RGBColor(0xB8, 0x4A, 0x3A)

FONT = "Arial"


def rgb(hex_str):
    return RGBColor.from_string(hex_str.replace("#", "").upper())


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def delete_shape(shape):
    el = shape._element
    el.getparent().remove(el)


def bring_to_front(shape):
    el = shape._element
    parent = el.getparent()
    parent.remove(el)
    parent.append(el)


def add_rect(slide, x, y, w, h, fill=WHITE, line=LINE, radius=0.06, line_width=1.0):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    if line is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line
        shape.line.width = Pt(line_width)
    try:
        shape.adjustments[0] = radius
    except Exception:
        pass
    try:
        shape.shadow.inherit = False
    except Exception:
        pass
    return shape


def add_text(slide, x, y, w, h, paras, anchor=MSO_ANCHOR.TOP, margins=(0, 0, 0, 0), wrap=True):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = wrap
    tf.margin_left = Inches(margins[0])
    tf.margin_right = Inches(margins[1])
    tf.margin_top = Inches(margins[2])
    tf.margin_bottom = Inches(margins[3])
    tf.vertical_anchor = anchor
    for i, spec in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = spec.get("align", PP_ALIGN.LEFT)
        p.level = spec.get("level", 0)
        p.line_spacing = spec.get("line_spacing", 1.0)
        if spec.get("space_before") is not None:
            p.space_before = Pt(spec["space_before"])
        if spec.get("space_after") is not None:
            p.space_after = Pt(spec["space_after"])
        run = p.add_run()
        run.text = spec.get("text", "")
        run.font.name = FONT
        run.font.size = Pt(spec.get("size", 12))
        run.font.bold = spec.get("bold", False)
        run.font.italic = spec.get("italic", False)
        run.font.color.rgb = spec.get("color", INK)
    return box


def add_eyebrow(slide, text):
    add_text(slide, 0.8, 0.30, 8.0, 0.25, [
        {"text": text.upper(), "size": 9, "bold": True, "color": MINT, "line_spacing": 1.0}
    ])


def add_page(slide, number, total=7):
    add_text(slide, 0.8, 7.07, 5.0, 0.22, [
        {"text": "Relay  ·  CIP SPARK 2026", "size": 8.5, "color": MUTED}
    ])
    add_text(slide, 11.6, 7.07, 0.93, 0.22, [
        {"text": f"{number:02d} / {total:02d}", "size": 8.5, "color": MUTED, "align": PP_ALIGN.RIGHT}
    ])


def content_base(slide, number, eyebrow):
    set_bg(slide, PAPER)
    add_eyebrow(slide, eyebrow)
    # thin rule under the header
    line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.20), Inches(11.73), Inches(0.018))
    line.fill.solid()
    line.fill.fore_color.rgb = LINE
    line.line.fill.background()
    accent = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.20), Inches(0.95), Inches(0.045))
    accent.fill.solid()
    accent.fill.fore_color.rgb = MINT
    accent.line.fill.background()
    add_page(slide, number)


def style_title(slide, text_override=None):
    title = slide.shapes.title
    tf = title.text_frame
    original = text_override
    if original is None:
        original = "".join("".join(rr.text for rr in pp.runs) for pp in tf.paragraphs)
    title.left = Inches(0.8)
    title.top = Inches(0.50)
    title.width = Inches(11.73)
    title.height = Inches(0.62)
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    r = p.add_run()
    r.text = original
    r.font.name = FONT
    r.font.size = Pt(28)
    r.font.bold = True
    r.font.color.rgb = INK
    return title


def label(slide, x, y, w, text, color=MINT, size=8.5):
    add_text(slide, x, y, w, 0.22, [
        {"text": text.upper(), "size": size, "bold": True, "color": color}
    ])


def card(slide, x, y, w, h, kicker, headline, body, kicker_color=MINT, footer=None):
    add_rect(slide, x, y, w, h, WHITE, LINE, 0.055)
    label(slide, x + 0.26, y + 0.22, w - 0.5, kicker, kicker_color, 8)
    add_text(slide, x + 0.26, y + 0.50, w - 0.52, 0.55, [
        {"text": headline, "size": 15, "bold": True, "color": INK, "line_spacing": 0.95}
    ])
    body_h = h - 1.30 - (0.35 if footer else 0)
    add_text(slide, x + 0.26, y + 1.12, w - 0.52, body_h, [
        {"text": body, "size": 10.8, "color": MUTED, "line_spacing": 1.16}
    ])
    if footer:
        add_text(slide, x + 0.26, y + h - 0.53, w - 0.52, 0.30, [
            {"text": footer, "size": 8.8, "italic": True, "color": MINT, "line_spacing": 1.05}
        ])


prs = Presentation(SRC)

# ---------- Slide 1 ----------
s1 = prs.slides[0]
logo = None
for sh in list(s1.shapes):
    if sh.shape_type == 13:  # picture
        logo = sh
        break
for sh in list(s1.shapes):
    if logo is None or sh._element is not logo._element:
        delete_shape(sh)
set_bg(s1, DARK)

# decorative ring
ring = s1.shapes.add_shape(MSO_SHAPE.OVAL, Inches(9.05), Inches(3.65), Inches(5.0), Inches(5.0))
ring.fill.background()
ring.line.color.rgb = RGBColor(0x1E, 0x4A, 0x40)
ring.line.width = Pt(1.2)
try:
    ring.shadow.inherit = False
except Exception:
    pass

bar = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.9), Inches(1.82), Inches(0.06), Inches(2.05))
bar.fill.solid()
bar.fill.fore_color.rgb = MINT
bar.line.fill.background()

add_text(s1, 1.16, 1.80, 7.8, 0.3, [
    {"text": "APPLICATION OF CIP SPARK", "size": 10.5, "bold": True, "color": MINT}
])
add_text(s1, 1.12, 2.20, 8.0, 1.05, [
    {"text": "Relay", "size": 64, "bold": True, "color": WHITE, "line_spacing": 0.9}
])
add_text(s1, 1.16, 3.30, 9.1, 0.95, [
    {"text": "One publishing layer for every social platform.", "size": 24, "color": RGBColor(0xD8, 0xE8, 0xE1), "line_spacing": 1.0}
])
add_text(s1, 1.16, 4.35, 8.6, 0.9, [
    {"text": "AI-assisted publishing for Malaysian SMEs. Built for the team that does everything.", "size": 12.5, "color": RGBColor(0xA9, 0xBD, 0xB6), "line_spacing": 1.2}
])
add_text(s1, 1.16, 6.55, 7.0, 0.3, [
    {"text": "Founder: Firdaus   ·   2026", "size": 9.5, "color": RGBColor(0x8F, 0xA5, 0x9E)}
])

# white card behind Cradle logo
logo_card = add_rect(s1, 9.72, 0.52, 2.92, 1.12, WHITE, None, 0.08)
if logo is not None:
    logo.left = Inches(9.95)
    logo.top = Inches(0.68)
    logo.width = Inches(2.45)
    logo.height = Inches(0.78)
    bring_to_front(logo)

# ---------- Slide 2 ----------
s2 = prs.slides[1]
for sh in list(s2.shapes):
    if sh._element is not s2.shapes.title._element:
        delete_shape(sh)
content_base(s2, 2, "01  ·  Project description")
style_title(s2, "PROJECT DESCRIPTION")
card(s2, 0.8, 1.55, 3.75, 3.05, "The problem", "Five platforms. One tired owner.",
     "An SME owner finishes at 7pm, then posts the same promotion five times. Five captions, five sets of rules, five chances to get it wrong. Agencies fill the gap, but their retainers are built for bigger budgets.",
     footer="The real cost is consistency.")
card(s2, 4.79, 1.55, 3.75, 3.05, "What Relay does", "Connect once. Publish everywhere.",
     "Relay links the accounts once. A team, or an AI agent, drafts, approves and publishes to X, Threads, TikTok, YouTube, Instagram and LinkedIn. The platform rules are handled in the background.",
     footer="One workflow, not another tab.")
card(s2, 8.78, 1.55, 3.75, 3.05, "What changes", "Hours back. A steadier brand.",
     "Less copying and pasting. Fewer missed posts. One place to see what went out and what failed. The team spends more time on the offer and less on the admin.",
     footer="The owner gets the evening back.")

# impact strip
add_rect(s2, 0.8, 4.85, 11.73, 1.55, MINT_SOFT, None, 0.05)
add_text(s2, 1.06, 5.05, 2.1, 0.28, [{"text": "PILOT TARGET", "size": 8.5, "bold": True, "color": MINT}])
add_text(s2, 1.06, 5.40, 10.9, 0.60, [
    {"text": "5-8 hours saved per week   ·   12+ consistent posts per month   ·   20 SMEs in the first cohort", "size": 15, "bold": True, "color": INK, "line_spacing": 1.0}
])
add_text(s2, 1.06, 6.00, 10.8, 0.25, [
    {"text": "Built for the 2-50 person company that needs enterprise discipline without an enterprise team.", "size": 9, "color": MUTED}
])

# ---------- Slide 3 ----------
s3 = prs.slides[2]
for sh in list(s3.shapes):
    if sh._element is not s3.shapes.title._element:
        delete_shape(sh)
content_base(s3, 3, "02  ·  Technology benchmarking")
style_title(s3, "TECHNOLOGY BENCHMARKING")
card(s3, 0.8, 1.55, 3.75, 3.45, "Our difference", "Agent-native, not dashboard-first.",
     "Relay's cloud MCP layer lets ChatGPT, Claude, Grok or Cursor publish through scoped tools. Credentials are isolated per tenant. The agent never sees a password or a raw platform token.",
     footer="So the agent can act without holding the keys.")
card(s3, 4.79, 1.55, 3.75, 3.45, "The competition", "Good schedulers. Different job.",
     "Metricool, Buffer, Hootsuite, Later and Publer are solid tools, but most are built for a human at a dashboard, priced in USD and not designed for agent workflows. For many SMEs, the real competitor is an agency retainer.",
     footer="So the buyer is not forced into another dashboard.")
card(s3, 8.78, 1.55, 3.75, 3.45, "The barrier", "Trust is the hard part.",
     "Platform API approvals, token security, retries, media rules and billing take time to get right. Relay already runs six adapters, rate limits and a live MCP layer. Local support and per-successful-post pricing make switching easier.",
     footer="So a competitor cannot copy it in a weekend.")

# proof strip
for x, w, kicker, text in [
    (0.8, 3.75, "LIVE MCP LAYER", "Agent clients connect through a private URL and scoped tools."),
    (4.79, 3.75, "6 PLATFORM ADAPTERS", "X, Threads, TikTok, YouTube, Instagram and LinkedIn."),
    (8.78, 3.75, "173 TESTS", "Publishing, billing and failure paths covered."),
]:
    add_rect(s3, x, 5.22, w, 1.02, WHITE, LINE, 0.05)
    label(s3, x + 0.22, 5.35, w - 0.4, kicker, MINT, 7.8)
    add_text(s3, x + 0.22, 5.61, w - 0.42, 0.45, [{"text": text, "size": 8.8, "color": MUTED, "line_spacing": 1.1}])

add_text(s3, 0.8, 6.50, 11.73, 0.30, [
    {"text": "The moat is not the model. It is the plumbing that makes the model safe to use.", "size": 10.5, "italic": True, "color": INK}
])

# ---------- Slide 4 ----------
s4 = prs.slides[3]
for sh in list(s4.shapes):
    if sh._element is not s4.shapes.title._element:
        delete_shape(sh)
content_base(s4, 4, "03  ·  Target market")
style_title(s4, "TARGET MARKET")

# TAM / SAM / SOM
for x, big, head, sub in [
    (0.8, "1.2m", "MSMEs in Malaysia", "Every business with a social presence is a candidate."),
    (4.79, "180k", "digitally active SMEs", "2-50 staff, active on two or more platforms. Plus ~4,000 small agencies."),
    (8.78, "1,000", "paying accounts by month 24", "Start with 100 waitlist SMEs. Prove retention, then scale."),
]:
    add_rect(s4, x, 1.55, 3.75, 1.95, WHITE, LINE, 0.05)
    add_text(s4, x + 0.26, 1.75, 3.2, 0.65, [{"text": big, "size": 32, "bold": True, "color": INK, "line_spacing": 0.9}])
    add_text(s4, x + 0.26, 2.36, 3.2, 0.26, [{"text": head, "size": 10.5, "bold": True, "color": MINT}])
    add_text(s4, x + 0.26, 2.66, 3.2, 0.60, [{"text": sub, "size": 9.0, "color": MUTED, "line_spacing": 1.1}])

# GTM panel
add_rect(s4, 0.8, 3.72, 11.73, 2.45, WHITE, LINE, 0.045)
label(s4, 1.06, 3.92, 5.0, "Go-to-market")
add_text(s4, 1.06, 4.16, 6.0, 0.38, [{"text": "Start narrow. Prove the workflow. Repeat.", "size": 15, "bold": True, "color": INK}])
add_text(s4, 1.06, 4.62, 5.30, 0.75, [
    {"text": "BEACHHEAD", "size": 8, "bold": True, "color": MINT, "space_after": 3},
    {"text": "Klang Valley and Johor SMEs in F&B, retail and services, plus boutique agencies.", "size": 9.8, "color": MUTED, "line_spacing": 1.12},
])
add_text(s4, 6.55, 4.62, 5.65, 0.75, [
    {"text": "OFFER", "size": 8, "bold": True, "color": MINT, "space_after": 3},
    {"text": "Free trial, guided setup, prepaid per successful post, agency volume plans.", "size": 9.8, "color": MUTED, "line_spacing": 1.12},
])
add_text(s4, 1.06, 5.45, 5.30, 0.55, [
    {"text": "CHANNELS", "size": 8, "bold": True, "color": MINT, "space_after": 2},
    {"text": "SME associations, co-working spaces, agency partners, BM/EN content, founder-led demos.", "size": 8.8, "color": MUTED, "line_spacing": 1.1},
])
add_text(s4, 6.55, 5.45, 5.65, 0.55, [
    {"text": "PROOF", "size": 8, "bold": True, "color": MINT, "space_after": 2},
    {"text": "Case studies from the first 20 pilots; referral credit after the first paid month.", "size": 8.8, "color": MUTED, "line_spacing": 1.1},
])
add_text(s4, 0.8, 6.34, 11.73, 0.25, [{"text": "Why now: platform APIs are open, AI agents are mainstream, and SME budgets no longer stretch to agency retainers.", "size": 9.2, "italic": True, "color": INK}])
add_text(s4, 0.8, 6.63, 11.73, 0.22, [{"text": "Market sizes are estimates. Base MSME count: SME Corp Malaysia.", "size": 7.5, "color": MUTED}])

# ---------- Slide 5 ----------
s5 = prs.slides[4]
for sh in list(s5.shapes):
    if sh._element is not s5.shapes.title._element:
        delete_shape(sh)
content_base(s5, 5, "04  ·  Product roadmap")
style_title(s5, "PRODUCT ROADMAP")

# current stage card
add_rect(s5, 0.8, 1.55, 4.05, 3.80, WHITE, LINE, 0.045)
label(s5, 1.06, 1.75, 3.5, "Today")
add_text(s5, 1.06, 2.02, 3.55, 0.55, [{"text": "TRL 7. Live, not a mock-up.", "size": 15, "bold": True, "color": INK}])
add_text(s5, 1.06, 2.62, 3.55, 2.55, [
    {"text": "Cloud product on GCP", "size": 10.0, "color": MUTED, "space_after": 4},
    {"text": "Six platform adapters", "size": 10.0, "color": MUTED, "space_after": 4},
    {"text": "Stripe billing and Resend email", "size": 10.0, "color": MUTED, "space_after": 4},
    {"text": "Owner console and waitlist onboarding", "size": 10.0, "color": MUTED, "space_after": 4},
    {"text": "Cloud MCP server with scoped tools", "size": 10.0, "color": MUTED, "space_after": 4},
    {"text": "173 automated tests passing", "size": 10.0, "color": MUTED, "space_after": 9},
    {"text": "Pre-revenue. First paid pilots are the next milestone.", "size": 8.9, "italic": True, "color": MINT, "line_spacing": 1.1},
])

# timeline panel
add_rect(s5, 5.10, 1.55, 7.43, 3.80, WHITE, LINE, 0.045)
label(s5, 5.36, 1.75, 4.0, "Next 18 months")
add_text(s5, 5.36, 2.02, 6.0, 0.35, [{"text": "Ship in measured steps.", "size": 15, "bold": True, "color": INK}])
line = s5.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(5.45), Inches(2.74), Inches(6.75), Inches(0.025))
line.fill.solid(); line.fill.fore_color.rgb = LINE; line.line.fill.background()

stages = [
    ("M1-3", "20 SME pilots; onboarding; billing hardening."),
    ("M4-6", "AI content engine; approval inbox; analytics v1."),
    ("M7-9", "Agency workspace; templates; BM/EN support."),
    ("M10-12", "Security and PDPA; 100 paying accounts."),
    ("M13-18", "300-500 accounts; partner channel; regional prep."),
]
for i, (when, what) in enumerate(stages):
    cx = 5.55 + i * 1.33
    dot = s5.shapes.add_shape(MSO_SHAPE.OVAL, Inches(cx), Inches(2.67), Inches(0.17), Inches(0.17))
    dot.fill.solid(); dot.fill.fore_color.rgb = MINT; dot.line.fill.background()
    add_text(s5, cx - 0.05, 2.94, 1.26, 0.24, [{"text": when, "size": 8.5, "bold": True, "color": MINT}])
    add_text(s5, cx - 0.05, 3.24, 1.26, 1.20, [{"text": what, "size": 8.3, "color": MUTED, "line_spacing": 1.12}])

add_text(s5, 5.36, 4.48, 6.85, 0.70, [
    {"text": "Each milestone has a go/no-go: usage, retention and publish success. No feature ships without a pilot using it.", "size": 9.2, "color": MUTED, "line_spacing": 1.12}
])

# targets strip
add_rect(s5, 0.8, 5.55, 11.73, 1.20, INK, None, 0.05)
add_text(s5, 1.06, 5.67, 4.0, 0.22, [{"text": "TARGETS BY MONTH 18", "size": 7.8, "bold": True, "color": MINT}])
for i, (value, caption) in enumerate([
    ("300-500", "paying accounts"),
    ("95%", "publish success"),
    ("<2%", "monthly churn"),
    ("2", "agency partners"),
]):
    x = 1.06 + i * 2.90
    add_text(s5, x, 5.90, 2.55, 0.35, [{"text": value, "size": 18, "bold": True, "color": WHITE}])
    add_text(s5, x, 6.27, 2.55, 0.22, [{"text": caption, "size": 8.3, "color": RGBColor(0xA9, 0xBD, 0xB6)}])

# ---------- Slide 6 ----------
s6 = prs.slides[5]
for sh in list(s6.shapes):
    if sh._element is not s6.shapes.title._element:
        delete_shape(sh)
content_base(s6, 6, "05  ·  Cost structure")
style_title(s6, "COST STRUCTURE/FUNDING UTILIZATION")

add_text(s6, 0.8, 1.50, 4.2, 0.75, [{"text": "RM150,000", "size": 34, "bold": True, "color": INK, "line_spacing": 0.9}])
add_text(s6, 4.9, 1.58, 3.0, 0.30, [{"text": "18-MONTH CIP SPARK REQUEST", "size": 8.5, "bold": True, "color": MINT}])
add_text(s6, 4.9, 1.86, 7.4, 0.30, [{"text": "65% development. 25% commercialisation. 10% delivery and compliance.", "size": 9.5, "color": MUTED}])

# table
rows, cols = 5, 4
left, top, width, height = Inches(0.8), Inches(2.30), Inches(11.73), Inches(2.20)
table = s6.shapes.add_table(rows, cols, left, top, width, height).table
table.columns[0].width = Inches(3.7)
table.columns[1].width = Inches(1.1)
table.columns[2].width = Inches(1.4)
table.columns[3].width = Inches(5.53)
table.rows[0].height = Inches(0.40)
for r in range(1, 5):
    table.rows[r].height = Inches(0.45)

data = [
    ["Area", "Share", "RM", "What it covers"],
    ["Product & technology", "65%", "97,500", "AI engine, cloud, billing, integrations, QA"],
    ["Commercialisation", "25%", "37,500", "Pilots, marketing, partners, research"],
    ["PM, compliance & IP", "10%", "15,000", "Delivery, PDPA, legal, trademark"],
    ["Total", "100%", "150,000", "18-month delivery plan"],
]
for r, row in enumerate(data):
    for c, val in enumerate(row):
        cell = table.cell(r, c)
        cell.text = ""
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT if c in (0, 3) else PP_ALIGN.CENTER
        run = p.add_run()
        run.text = val
        run.font.name = FONT
        run.font.size = Pt(9.5 if r == 0 else 10)
        run.font.bold = (r == 0 or r == 4)
        run.font.color.rgb = WHITE if r == 0 else INK
        cell.fill.solid()
        if r == 0:
            cell.fill.fore_color.rgb = INK
        elif r == 4:
            cell.fill.fore_color.rgb = MINT_SOFT
        else:
            cell.fill.fore_color.rgb = WHITE
        cell.margin_left = Inches(0.12)
        cell.margin_right = Inches(0.08)
        cell.margin_top = Inches(0.02)
        cell.margin_bottom = Inches(0.02)

# detail cards
for x, w, kicker, amount, detail in [
    (0.8, 3.75, "DEVELOPMENT", "RM97,500", "AI engine 35k  ·  cloud, billing & security 30k  ·  integrations & QA 32.5k"),
    (4.79, 3.75, "COMMERCIALISATION", "RM37,500", "Pilots 12k  ·  marketing 12k  ·  partners 8k  ·  research 5.5k"),
    (8.78, 3.75, "PM, COMPLIANCE & IP", "RM15,000", "Delivery 6k  ·  PDPA/legal 5k  ·  IP & domains 4k"),
]:
    add_rect(s6, x, 4.80, w, 1.38, WHITE, LINE, 0.05)
    label(s6, x + 0.22, 4.94, w - 0.4, kicker, MINT, 7.8)
    add_text(s6, x + 0.22, 5.18, w - 0.42, 0.30, [{"text": amount, "size": 15, "bold": True, "color": INK}])
    add_text(s6, x + 0.22, 5.54, w - 0.42, 0.50, [{"text": detail, "size": 8.3, "color": MUTED, "line_spacing": 1.12}])

add_text(s6, 0.8, 6.38, 11.7, 0.45, [
    {"text": "Cradle's development floor is 60%; this plan sits at 65%. If approved lower, every line scales proportionally and development stays above the floor.", "size": 8.8, "color": MUTED, "line_spacing": 1.1}
])

# ---------- Slide 7 ----------
s7 = prs.slides[6]
for sh in list(s7.shapes):
    if sh._element is not s7.shapes.title._element:
        delete_shape(sh)
content_base(s7, 7, "06  ·  Management team")
style_title(s7, "MANAGEMENT TEAM")

# founder card
add_rect(s7, 0.8, 1.55, 5.15, 4.20, WHITE, LINE, 0.045)
mono = s7.shapes.add_shape(MSO_SHAPE.OVAL, Inches(1.08), Inches(1.83), Inches(1.05), Inches(1.05))
mono.fill.solid(); mono.fill.fore_color.rgb = MINT_SOFT; mono.line.color.rgb = MINT; mono.line.width = Pt(1)
add_text(s7, 1.08, 1.99, 1.05, 0.60, [{"text": "F", "size": 28, "bold": True, "color": INK, "align": PP_ALIGN.CENTER}])
add_text(s7, 2.38, 1.88, 3.2, 0.38, [{"text": "Firdaus", "size": 20, "bold": True, "color": INK}])
add_text(s7, 2.38, 2.28, 3.2, 0.25, [{"text": "FOUNDER  ·  PRODUCT & ENGINEERING", "size": 7.8, "bold": True, "color": MINT}])
add_text(s7, 2.38, 2.56, 3.2, 0.26, [{"text": "Based in Malaysia. Full-time on Relay.", "size": 8.5, "italic": True, "color": MINT}])
add_text(s7, 1.08, 3.02, 4.55, 1.55, [
    {"text": "10+ years in manufacturing engineering at a multinational, leading process improvement, automation, quality and cross-functional teams. Since 2024, I have worked hands-on with ChatGPT and AI agents. I built Relay's cloud, platform integrations, billing and MCP layer.", "size": 9.6, "color": MUTED, "line_spacing": 1.16}
])
for i, (value, caption) in enumerate([("6", "platform adapters"), ("173", "automated tests"), ("1", "live product")]):
    x = 1.08 + i * 1.55
    add_text(s7, x, 4.80, 1.45, 0.32, [{"text": value, "size": 18, "bold": True, "color": INK}])
    add_text(s7, x, 5.16, 1.45, 0.22, [{"text": caption, "size": 7.6, "color": MUTED}])

# right cards
add_rect(s7, 6.15, 1.55, 6.38, 2.00, WHITE, LINE, 0.045)
label(s7, 6.42, 1.75, 5.8, "What I bring")
add_text(s7, 6.42, 2.03, 5.85, 0.32, [{"text": "Shop-floor discipline, applied to software.", "size": 13, "bold": True, "color": INK}])
add_text(s7, 6.42, 2.43, 5.85, 1.00, [{"text": "Define the process. Remove the waste. Measure what ships. I know how to run a pilot, not just ship a demo. I have shipped the whole stack myself: product, integrations, billing and MCP.", "size": 9.4, "color": MUTED, "line_spacing": 1.14}])

add_rect(s7, 6.15, 3.75, 6.38, 2.00, WHITE, LINE, 0.045)
label(s7, 6.42, 3.95, 5.8, "Around the founder")
add_text(s7, 6.42, 4.23, 5.85, 0.32, [{"text": "Small team. Senior support where it counts.", "size": 13, "bold": True, "color": INK}])
add_text(s7, 6.42, 4.63, 5.85, 1.00, [{"text": "SME operators for pilot feedback. Legal, PDPA and security specialists engaged as paid pilots scale. The team is founder-led today; advisors are added when their expertise is needed, not for a logo.", "size": 9.1, "color": MUTED, "line_spacing": 1.13}])

add_text(s7, 0.8, 6.18, 11.73, 0.40, [
    {"text": "\"I am not building another scheduler. I am building the layer that lets a small team publish like a bigger one.\"", "size": 11.5, "italic": True, "color": INK}
])

prs.save(OUT)
print("saved", OUT)

