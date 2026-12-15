from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
old='''def card(slide, x, y, w, h, kicker, headline, body, kicker_color=MINT):
    add_rect(slide, x, y, w, h, WHITE, LINE, 0.055)
    label(slide, x + 0.26, y + 0.22, w - 0.5, kicker, kicker_color, 8)
    add_text(slide, x + 0.26, y + 0.50, w - 0.52, 0.55, [
        {"text": headline, "size": 15, "bold": True, "color": INK, "line_spacing": 0.95}
    ])
    add_text(slide, x + 0.26, y + 1.12, w - 0.52, h - 1.30, [
        {"text": body, "size": 10.5, "color": MUTED, "line_spacing": 1.15}
    ])'''
new='''def card(slide, x, y, w, h, kicker, headline, body, kicker_color=MINT, footer=None):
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
        ])'''
if old not in s: raise SystemExit("old card helper not found")
s=s.replace(old,new)
p.write_text(s, encoding="utf-8")
print("card helper updated")
