# rendered mascot: crop the round 3 draft renders to a tight square (same box for every theme of a draft, so they align), so the
# 48 and 32 px checks show the turtle at the size it would really have. Drafts only: the final build frames the camera
# tightly instead. Run from the app root: python pipeline/brand/crop-drafts-v3.py
# Needs Pillow (used here for draft previews only; the shipped assets will be made with an app-local tool).
from pathlib import Path
from PIL import Image

d = Path("docs/brand/mascot/drafts-v3/render")
for draft in "abcd":
    files = [d / f"{draft}-{t}.png" for t in ("light", "dark", "lowglare")] + [d / f"{draft}-sil.png"]
    # the figure's own box (from the shadow-free silhouette), plus room below for the contact shadow
    box = Image.open(d / f"{draft}-sil.png").convert("RGBA").split()[3].point(lambda v: 255 if v > 24 else 0).getbbox()
    w, h = box[2] - box[0], box[3] - box[1]
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2 + h * 0.05
    side = min(max(w, h * 1.1) * 1.16, 512)
    cx = min(max(cx, side / 2), 512 - side / 2); cy = min(max(cy, side / 2), 512 - side / 2)
    crop = tuple(round(v) for v in (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2))
    for f in files:
        Image.open(f).convert("RGBA").crop(crop).save(f.with_name(f.stem + "-t.png"), optimize=True)
    print(draft, "box", crop, "side", round(side))
