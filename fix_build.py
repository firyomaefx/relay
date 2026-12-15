from pathlib import Path
p=Path("build_cip_deck.py")
s=p.read_text(encoding="utf-8")
s=s.replace("for sh in list(s1.shapes):\n    if sh is not logo:\n        delete_shape(sh)", "for sh in list(s1.shapes):\n    if logo is None or sh._element is not logo._element:\n        delete_shape(sh)")
for n in range(2,8):
    s=s.replace(f"for sh in list(s{n}.shapes):\n    if sh != s{n}.shapes.title:\n        delete_shape(sh)", f"for sh in list(s{n}.shapes):\n    if sh._element is not s{n}.shapes.title._element:\n        delete_shape(sh)")
p.write_text(s, encoding="utf-8")
print("ok")
