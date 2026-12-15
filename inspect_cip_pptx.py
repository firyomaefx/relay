from pptx import Presentation
from pptx.util import Emu
import json, sys

path = sys.argv[1]
prs = Presentation(path)
print(f"slides={len(prs.slides)} width={prs.slide_width} height={prs.slide_height} inches={prs.slide_width/914400:.2f}x{prs.slide_height/914400:.2f}")
for i, slide in enumerate(prs.slides, 1):
    print(f"\n=== SLIDE {i} layout={slide.slide_layout.name!r} ===")
    for j, shape in enumerate(slide.shapes):
        info = {
            "idx": j,
            "name": shape.name,
            "type": str(shape.shape_type),
            "left": round(shape.left / 914400, 2) if shape.left is not None else None,
            "top": round(shape.top / 914400, 2) if shape.top is not None else None,
            "width": round(shape.width / 914400, 2) if shape.width is not None else None,
            "height": round(shape.height / 914400, 2) if shape.height is not None else None,
        }
        print(json.dumps(info))
        if shape.has_text_frame:
            for k, p in enumerate(shape.text_frame.paragraphs):
                txt = "".join(r.text for r in p.runs)
                print(f"  p{k} level={p.level} text={txt!r}")
        if shape.has_table:
            for r, row in enumerate(shape.table.rows):
                vals = [cell.text for cell in row.cells]
                print(f"  row{r} {vals}")
        if shape.has_chart:
            print("  [chart]")
    if slide.has_notes_slide:
        notes = slide.notes_slide.notes_text_frame.text
        if notes:
            print("  NOTES:", notes.replace("\n", " | "))
