from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
s=s.replace('add_text(s7, 1.08, 2.70, 4.4, 0.26, [{"text": "Based in Malaysia. Full-time on Relay.", "size": 8.5, "italic": True, "color": MINT}])', 'add_text(s7, 2.38, 2.56, 3.2, 0.26, [{"text": "Based in Malaysia. Full-time on Relay.", "size": 8.5, "italic": True, "color": MINT}])')
s=s.replace('add_text(s7, 6.42, 2.43, 5.85, 0.95, [{"text": "Define the process. Remove the waste. Measure what ships. I know how to run a pilot, not just ship a demo.", "size": 9.8, "color": MUTED, "line_spacing": 1.16}])', 'add_text(s7, 6.42, 2.43, 5.85, 1.00, [{"text": "Define the process. Remove the waste. Measure what ships. I know how to run a pilot, not just ship a demo. I have shipped the whole stack myself: product, integrations, billing and MCP.", "size": 9.4, "color": MUTED, "line_spacing": 1.14}])')
s=s.replace('add_text(s7, 6.42, 4.63, 5.85, 1.00, [{"text": "SME operators for pilot feedback. Legal, PDPA and security specialists engaged as paid pilots scale. The open gap is senior SaaS go-to-market and platform partnerships; CIP funding helps close it.", "size": 9.3, "color": MUTED, "line_spacing": 1.14}])', 'add_text(s7, 6.42, 4.63, 5.85, 1.00, [{"text": "SME operators for pilot feedback. Legal, PDPA and security specialists engaged as paid pilots scale. The team is founder-led today; advisors are added when their expertise is needed, not for a logo.", "size": 9.1, "color": MUTED, "line_spacing": 1.13}])')
p.write_text(s, encoding="utf-8")
print("slide 7 text updated")
