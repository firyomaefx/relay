from pptx import Presentation
from pptx.util import Emu
p=Presentation(r"C:\Users\User\Downloads\cip_spark_pitch_template.pptx")
for i,s in enumerate(p.slides,1):
    print(f"\nSLIDE {i}")
    for sh in s.shapes:
        if not sh.has_text_frame: continue
        print(f" shape={sh.name} type={sh.shape_type} frame=({sh.left/914400:.2f},{sh.top/914400:.2f},{sh.width/914400:.2f},{sh.height/914400:.2f})")
        tf=sh.text_frame
        print(f"  wordwrap={tf.word_wrap} autosize={tf.auto_size} margins=({tf.margin_left},{tf.margin_right},{tf.margin_top},{tf.margin_bottom})")
        for j,par in enumerate(tf.paragraphs):
            print(f"  p{j} align={par.alignment} level={par.level} space_before={par.space_before} space_after={par.space_after} line={par.line_spacing}")
            for r in par.runs:
                f=r.font
                print(f"    run text={r.text!r} size={f.size} bold={f.bold} italic={f.italic} name={f.name} color={f.color.rgb if f.color and f.color.type is not None else None}")
