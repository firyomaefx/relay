from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
start=s.index("# TAM / SAM / SOM")
end=s.index("# ---------- Slide 5 ----------")
new='''# TAM / SAM / SOM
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

'''
s=s[:start]+new+s[end:]
p.write_text(s, encoding="utf-8")
print("slide 4 updated")
