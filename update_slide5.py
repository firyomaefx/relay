from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
start=s.index("# current stage card")
end=s.index("# ---------- Slide 6 ----------")
new='''# current stage card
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

'''
s=s[:start]+new+s[end:]
p.write_text(s, encoding="utf-8")
print("slide 5 updated")
