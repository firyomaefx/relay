from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
start=s.index("card(s2, 0.8, 1.55, 3.75, 3.15")
end=s.index("# ---------- Slide 4 ----------")
new='''card(s2, 0.8, 1.55, 3.75, 3.05, "The problem", "Five platforms. One tired owner.",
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

'''
s=s[:start]+new+s[end:]
p.write_text(s, encoding="utf-8")
print("slides 2-3 updated")
