"""검수 시트: spec의 자막이 가장 길게 떠 있는 시점의 프레임을 뽑아 한 장으로 묶는다. 사용: python3 preview_sheet.py <spec.json> <out.png> [시각...]"""
import json, os, sys
from PIL import Image, ImageDraw
import render_short as R
spec = json.load(open(sys.argv[1], encoding="utf-8")); base = os.path.dirname(os.path.abspath(sys.argv[1]))
shots = spec["shots"]; bigs = [R.load_cover(os.path.join(base, s["image"])) for s in shots]
for c in spec["captions"]:
    if spec.get("cap_align") and c.get("style", "cap") == "cap": c.setdefault("align", spec["cap_align"])
caps = [(c, R.caption_layer(c)) for c in spec["captions"]]
times = [float(x) for x in sys.argv[3:]] or [(c["start"] + c["end"]) / 2 for c in spec["captions"]]
def frame_at(t):
    k = max(j for j, s in enumerate(shots) if s["start"] <= t or j == 0); s = shots[k]
    def render(j, tt):
        sj = shots[j]; dur = sj["end"] - sj["start"] + (R.XFADE if j < len(shots) - 1 else 0)
        return R.camera_frame(bigs[j], sj["move"], (tt - sj["start"]) / dur)
    f = render(k, t)
    if k > 0 and t < s["start"] + R.XFADE: f = Image.blend(render(k - 1, t), f, R.ease((t - s["start"]) / R.XFADE))
    f = f.convert("RGBA")
    for c, lay in caps:
        if R.alpha_at(t, c["start"], c["end"]) > 0: f.alpha_composite(lay)
    return f.convert("RGB")
tiles = []
for t in times:
    im = frame_at(t); d = ImageDraw.Draw(im)
    for y in (1536, 1344):   # 쇼츠 하단 UI 안전선(하단 20%·30%) 점선
        for x in range(0, 1080, 40): d.line((x, y, x + 20, y), fill=(255, 0, 0), width=3)
    d.text((20, 20), f"{t:.1f}s", fill=(255, 0, 0)); tiles.append(im.resize((360, 640)))
sheet = Image.new("RGB", (360 * len(tiles), 640), "white")
for i, t in enumerate(tiles): sheet.paste(t, (i * 360, 0))
sheet.save(sys.argv[2])
