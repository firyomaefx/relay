from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
s=s.replace('add_rect(s7, 0.8, 1.55, 5.15, 4.55, WHITE, LINE, 0.045)', 'add_rect(s7, 0.8, 1.55, 5.15, 4.20, WHITE, LINE, 0.045)')
s=s.replace('''add_text(s7, 1.08, 3.02, 4.55, 2.55, [
    {"text": "10+ years in manufacturing engineering at a multinational, leading process improvement, automation, quality and cross-functional teams. Since 2024, I have worked hands-on with ChatGPT and AI agents. I built Relay's cloud, platform integrations, billing and MCP layer.", "size": 9.8, "color": MUTED, "line_spacing": 1.18}
])
add_text(s7, 1.08, 5.62, 4.4, 0.28, [{"text": "Based in Malaysia. Full-time on Relay.", "size": 8.5, "italic": True, "color": MINT}])''', '''add_text(s7, 1.08, 2.70, 4.4, 0.26, [{"text": "Based in Malaysia. Full-time on Relay.", "size": 8.5, "italic": True, "color": MINT}])
add_text(s7, 1.08, 3.02, 4.55, 1.55, [
    {"text": "10+ years in manufacturing engineering at a multinational, leading process improvement, automation, quality and cross-functional teams. Since 2024, I have worked hands-on with ChatGPT and AI agents. I built Relay's cloud, platform integrations, billing and MCP layer.", "size": 9.6, "color": MUTED, "line_spacing": 1.16}
])
for i, (value, caption) in enumerate([("6", "platform adapters"), ("173", "automated tests"), ("1", "live product")]):
    x = 1.08 + i * 1.55
    add_text(s7, x, 4.80, 1.45, 0.32, [{"text": value, "size": 18, "bold": True, "color": INK}])
    add_text(s7, x, 5.16, 1.45, 0.22, [{"text": caption, "size": 7.6, "color": MUTED}])''')
s=s.replace('add_rect(s7, 6.15, 1.55, 6.38, 2.05, WHITE, LINE, 0.045)', 'add_rect(s7, 6.15, 1.55, 6.38, 2.00, WHITE, LINE, 0.045)')
s=s.replace('add_rect(s7, 6.15, 3.75, 6.38, 2.05, WHITE, LINE, 0.045)', 'add_rect(s7, 6.15, 3.75, 6.38, 2.00, WHITE, LINE, 0.045)')
s=s.replace('add_text(s7, 0.8, 6.38, 11.73, 0.40, [', 'add_text(s7, 0.8, 6.18, 11.73, 0.40, [')
p.write_text(s, encoding="utf-8")
print("slide 7 updated")
