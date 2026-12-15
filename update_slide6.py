from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
start=s.index("# table\nrows, cols = 4, 4")
end=s.index("# detail cards")
new='''# table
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

'''
s=s[:start]+new+s[end:]
# move detail cards down slightly to clear total row
s=s.replace("add_rect(s6, x, 4.55, w, 1.45, WHITE, LINE, 0.05)", "add_rect(s6, x, 4.80, w, 1.38, WHITE, LINE, 0.05)")
s=s.replace('label(s6, x + 0.22, 4.70, w - 0.4, kicker, MINT, 7.8)', 'label(s6, x + 0.22, 4.94, w - 0.4, kicker, MINT, 7.8)')
s=s.replace('add_text(s6, x + 0.22, 4.94, w - 0.42, 0.30, [{"text": amount, "size": 15, "bold": True, "color": INK}])', 'add_text(s6, x + 0.22, 5.18, w - 0.42, 0.30, [{"text": amount, "size": 15, "bold": True, "color": INK}])')
s=s.replace('add_text(s6, x + 0.22, 5.30, w - 0.42, 0.55, [{"text": detail, "size": 8.3, "color": MUTED, "line_spacing": 1.12}])', 'add_text(s6, x + 0.22, 5.54, w - 0.42, 0.50, [{"text": detail, "size": 8.3, "color": MUTED, "line_spacing": 1.12}])')
s=s.replace('add_text(s6, 0.8, 6.25, 11.7, 0.45, [', 'add_text(s6, 0.8, 6.38, 11.7, 0.45, [')
p.write_text(s, encoding="utf-8")
print("slide 6 updated")
