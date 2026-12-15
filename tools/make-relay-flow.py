from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

W, H = 1600, 820
bg = "#F4F4F1"
ink = "#111311"
muted = "#6B706B"
line = "#DDDED8"
card = "#FFFFFF"
accent = "#0F6B45"
mint = "#DDF3E5"
gold = "#B78B4A"

img = Image.new("RGB", (W, H), bg)
d = ImageDraw.Draw(img)

def font(name, size):
    paths = {
        "bold": ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"],
        "semibold": ["C:/Windows/Fonts/seguisb.ttf", "C:/Windows/Fonts/arialbd.ttf"],
        "regular": ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"],
        "mono": ["C:/Windows/Fonts/consola.ttf", "C:/Windows/Fonts/arial.ttf"],
    }
    for p in paths[name]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

f_title = font("bold", 54)
f_sub = font("regular", 20)
f_label = font("bold", 12)
f_card = font("bold", 25)
f_body = font("regular", 16)
f_body_sm = font("regular", 14)
f_mono = font("mono", 14)
f_footer = font("regular", 14)

def rounded(box, radius, fill, outline=None, width=1):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def arrow(x1, y1, x2, y2):
    d.line((x1, y1, x2, y2), fill="#B9BDB5", width=3)
    d.polygon([(x2, y2), (x2-12, y2-7), (x2-12, y2+7)], fill="#B9BDB5")

# Header
d.text((70, 48), "Relay", font=font("bold", 28), fill=ink)
d.text((150, 50), "publishing control plane", font=f_sub, fill=muted)
d.text((70, 106), "One flow. Every channel.", font=f_title, fill=ink)
d.text((70, 178), "Self-hosted console + MCP server — from install to a published post.", font=f_sub, fill=muted)
d.rounded_rectangle((70, 222, 250, 252), radius=15, fill=mint)
d.text((86, 229), "CONSOLE + MCP", font=f_label, fill=accent)

# Cards
cards = [
    ("01", "INSTALL", "Run Relay", ["Node 24", "npm run build", "npm start"], "install"),
    ("02", "CONNECT", "Link accounts", ["OAuth per platform", "Encrypted tokens", "Simulated mode for demos"], "connect"),
    ("03", "COMPOSE", "Human or agent", ["Browser console", "Claude / Cursor / Grok", "19 MCP tools"], "compose"),
    ("04", "CONTROL", "Relay core", ["Validate & preview", "Schedule & queue", "Per-part billing"], "relay"),
    ("05", "PUBLISH", "Five networks", ["X · Threads", "TikTok · YouTube", "Instagram"], "publish"),
]

x0, y0, cw, ch, gap = 70, 330, 278, 330, 27
centers = []
for i, (num, label, title, bullets, kind) in enumerate(cards):
    x = x0 + i * (cw + gap)
    y = y0
    centers.append(x + cw / 2)
    rounded((x, y, x + cw, y + ch), 24, card, line)
    d.text((x + 24, y + 22), num, font=f_label, fill=gold)
    d.text((x + 24, y + 46), label, font=f_label, fill=muted)

    # icon circle
    cx, cy = x + cw - 54, y + 62
    d.ellipse((cx-24, cy-24, cx+24, cy+24), fill=mint)
    if kind == "install":
        d.line((cx, cy-12, cx, cy+12), fill=accent, width=3)
        d.line((cx-7, cy+5, cx, cy+12, cx+7, cy+5), fill=accent, width=3)
    elif kind == "connect":
        d.line((cx-10, cy-9, cx+2, cy+3), fill=accent, width=4)
        d.line((cx-2, cy-10, cx+10, cy+2), fill=accent, width=4)
        d.ellipse((cx-14, cy-14, cx-4, cy-4), outline=accent, width=3)
        d.ellipse((cx+4, cy+4, cx+14, cy+14), outline=accent, width=3)
    elif kind == "compose":
        d.line((cx-12, cy+12, cx+9, cy-9), fill=accent, width=4)
        d.line((cx-12, cy+12, cx-4, cy+12), fill=accent, width=4)
        d.line((cx-12, cy+12, cx-12, cy+4), fill=accent, width=4)
    elif kind == "relay":
        d.ellipse((cx-13, cy-13, cx+13, cy+13), outline=accent, width=3)
        d.ellipse((cx-4, cy-4, cx+4, cy+4), fill=accent)
    else:
        for dx, dy in [(-10, -8), (0, -8), (10, -8), (-10, 4), (0, 4), (10, 4)]:
            d.ellipse((cx+dx-3, cy+dy-3, cx+dx+3, cy+dy+3), fill=accent)

    d.text((x + 24, y + 116), title, font=f_card, fill=ink)
    ty = y + 166
    for b in bullets:
        d.ellipse((x + 24, ty + 7, x + 30, ty + 13), fill=accent)
        d.text((x + 40, ty), b, font=f_body_sm, fill=muted)
        ty += 36

# arrows between cards
for i in range(4):
    x1 = x0 + i * (cw + gap) + cw + 5
    x2 = x0 + (i + 1) * (cw + gap) - 5
    y = y0 + ch / 2
    arrow(x1, y, x2, y)

# Lower band
by = 710
d.rounded_rectangle((70, by, 1530, by + 56), radius=18, fill="#111311")
d.text((94, by + 18), "CONSOLE", font=f_label, fill="#DDF3E5")
d.text((170, by + 16), "compose · queue · history · billing", font=f_body, fill="#F4F4F1")
d.text((690, by + 18), "MCP", font=f_label, fill="#DDF3E5")
d.text((738, by + 16), "Claude · Cursor · Grok · DeepSeek", font=f_body, fill="#F4F4F1")
d.text((1165, by + 18), "ONE DATA DIR", font=f_label, fill="#DDF3E5")
d.text((1278, by + 16), "encrypted · self-hosted", font=f_body, fill="#F4F4F1")

# Footer
d.text((70, 790), "No vendor database in the middle · per-part billing · simulated mode without credentials", font=f_footer, fill=muted)

img.save("docs/assets/relay-flow.png", "PNG", optimize=True)
print("wrote docs/assets/relay-flow.png", img.size)
