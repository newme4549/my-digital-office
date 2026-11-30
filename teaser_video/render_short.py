"""『관찰자의 시선』 3D 쇼츠 렌더러 (Claude, 20261127)
[T0 티저용 복사본: 끝 화면 제목 여러 줄 지원만 수정. 원본은 render_short.ORIGINAL.py]

사용: python3 render_short.py <spec.json> <out.mp4>
- 세로 1080x1920, 30fps. 이미지 5~6장을 컷 순서대로 이어 붙이고 컷마다 천천히 카메라를 움직인다.
- 자막은 Pretendard로 영상 위에 얹는다(이미지 안 글자 없음).
- 음악 파일이 spec에 없으면 무음 트랙으로 만든다.
- spec "cap_align": "center"면 장면 자막을 가운데 정렬(11/29, 유튜브 쇼츠 화면에서 왼쪽 쏠림 보정).
"""
import json, math, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = {k: os.path.join(HERE, "fonts", f"Pretendard-{k}.otf") for k in ("Regular", "SemiBold", "Bold")}
XFADE = 0.5          # 컷 사이 디졸브(초)
TXT_FADE = 0.35      # 자막 페이드(초)
CAP_AXIS = 500       # align=center 자막의 가운데 축(x). 화면 중심 540보다 조금 왼쪽


def ease(t):
    return 0.5 - 0.5 * math.cos(math.pi * max(0.0, min(1.0, t)))


def load_cover(path):
    """비율을 지키며 1080x1920을 덮도록 확대(1~2px만 잘림). 카메라 이동 여유를 위해 1.15배 크게."""
    im = Image.open(path).convert("RGB")
    s = max(W / im.width, H / im.height) * 1.15
    return im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)


def camera_frame(big, move, p):
    """move: push(밀어 들어가기) / pull(당기기) / pan_r / pan_l / pan_u. p: 0~1"""
    e = ease(p)
    bw, bh = big.size
    base = 1 / 1.15                       # 1.0 = 화면에 딱 맞는 크기
    if move == "push":
        z = base * (1.0 - 0.10 * e) * 1.10
    elif move == "pull":
        z = base * (1.0 - 0.10 * (1 - e)) * 1.10
    elif move == "still":                 # 가장자리까지 인물이 있는 컷: 거의 고정
        z = base * (1.0 - 0.012 * e)
    else:
        z = base * 1.06
    cw, ch = bw * z, bh * z               # 잘라 낼 영역 크기 (원본 좌표)
    cx, cy = bw / 2, bh / 2
    span_x, span_y = (bw - cw) / 2, (bh - ch) / 2
    if move == "pan_r":
        cx += span_x * (-0.8 + 1.6 * e)
    elif move == "pan_l":
        cx += span_x * (0.8 - 1.6 * e)
    elif move == "pan_u":
        cy += span_y * (0.6 - 1.2 * e)
    box = (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2)
    return big.resize((W, H), Image.BICUBIC, box=box)


def wrap_lines(text):
    return text.split("\n")


def caption_layer(item):
    """자막 1개를 투명 레이어로 그린다."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    style = item.get("style", "cap")
    if style == "cap":                    # 장면 자막: 왼쪽 정렬, 반투명 띠
        f = ImageFont.truetype(FONT["Bold"], item.get("size", 64))
        small = ImageFont.truetype(FONT["SemiBold"], 34)
        lines = wrap_lines(item["text"])
        lh = int(f.size * 1.32)
        tw = max(d.textlength(l, font=f) for l in lines)
        if item.get("note"):
            tw = max(tw, d.textlength(item["note"], font=small))
        y = item.get("y", 1240)
        center = item.get("align") == "center"
        # center: 쇼츠 오른쪽 버튼(약 x>960)을 피해 화면 가운데에서 왼쪽으로 조금 치우친 축
        x = round(CAP_AXIS - tw / 2) if center else 76
        extra = 50 if item.get("note") else 0
        pad = 30
        d.rounded_rectangle((x - pad, y - pad, x + tw + pad, y + lh * len(lines) + extra + pad - 10),
                            radius=22, fill=(20, 22, 31, 150))
        for i, l in enumerate(lines):
            lx = x + (tw - d.textlength(l, font=f)) / 2 if center else x
            d.text((lx, y + i * lh), l, font=f, fill=(255, 255, 255, 255))
        if item.get("note"):
            nx = x + (tw - d.textlength(item["note"], font=small)) / 2 if center else x
            d.text((nx, y + lh * len(lines) + 4), item["note"], font=small, fill=(225, 220, 210, 255))
    elif style == "end":                  # 끝 화면: 가운데, 하늘 쪽 여백
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        # [T0 수정] 제목이 길면 "\n"으로 여러 줄, "title_size"로 글자 크기 지정(기본 120 = 원본과 동일)
        tsz = item.get("title_size", 120)
        tlh = int(tsz * 1.2)
        tlines = item["title"].split("\n")
        by_dy = len(tlines) * tlh + 24    # 한 줄·120px이면 168 = 원본과 동일
        date_dy = by_dy + 102             # 원본 270
        rows = [(l, ImageFont.truetype(FONT["Bold"], tsz), (255, 255, 255, 255), i * tlh) for i, l in enumerate(tlines)]
        rows += [(item["byline"], ImageFont.truetype(FONT["SemiBold"], 46), (240, 236, 228, 255), by_dy),
                 (item["date"], ImageFont.truetype(FONT["Bold"], 50), (255, 255, 255, 255), date_dy)]
        y0 = item.get("y", 330)
        if item.get("panel"):             # 밝은 배경용 반투명 바탕
            ImageDraw.Draw(layer).rounded_rectangle((140, y0 - 34, W - 140, y0 + date_dy + 102), radius=34, fill=(20, 22, 31, 120))
        for txt, f, col, dy in rows:
            tw = sd.textlength(txt, font=f)
            sd.text(((W - tw) / 2, y0 + dy), txt, font=f, fill=(10, 12, 24, 170))
        sh = sh.filter(ImageFilter.GaussianBlur(10))
        layer.alpha_composite(sh)
        d = ImageDraw.Draw(layer)
        for txt, f, col, dy in rows:
            tw = d.textlength(txt, font=f)
            if dy == date_dy:                 # 날짜 줄은 주황 테두리 알약
                d.rounded_rectangle(((W - tw) / 2 - 34, y0 + dy - 18, (W + tw) / 2 + 34, y0 + dy + 76),
                                    radius=48, fill=(20, 22, 31, 120), outline=(255, 140, 60, 255), width=3)
            d.text(((W - tw) / 2, y0 + dy), txt, font=f, fill=col)
    return layer


def alpha_at(t, a, b):
    if t < a or t > b:
        return 0.0
    return min(1.0, (t - a) / TXT_FADE, (b - t) / TXT_FADE)


def main(spec_path, out):
    spec = json.load(open(spec_path, encoding="utf-8"))
    base = os.path.dirname(os.path.abspath(spec_path))
    shots = spec["shots"]
    bigs = [load_cover(os.path.join(base, s["image"])) for s in shots]
    for c in spec["captions"]:            # spec 전체 기본 정렬 (cap_align: "center")
        if spec.get("cap_align") and c.get("style", "cap") == "cap":
            c.setdefault("align", spec["cap_align"])
    caps = [(c, caption_layer(c)) for c in spec["captions"]]
    total = shots[-1]["end"]
    n = int(round(total * FPS))
    music = spec.get("music")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-"]
    if music:
        cmd += ["-i", os.path.join(base, music)]
    else:
        cmd += ["-f", "lavfi", "-t", str(total), "-i", "anullsrc=r=48000:cl=stereo"]
    afilter = f"atrim=0:{total},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=t=in:d=0.5,afade=t=out:st={total-1.5}:d=1.5" if music else "anull"
    cmd += ["-filter:a", afilter, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "slow", "-crf", str(spec.get("crf", 18)),
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-t", str(total), "-movflags", "+faststart", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        t = i / FPS
        k = max(j for j, s in enumerate(shots) if s["start"] <= t or j == 0)
        s = shots[k]
        # 앞 컷과 겹치는 디졸브 구간: 이전 컷이 XFADE초 더 이어진다
        def render(j, tt):
            sj = shots[j]
            dur = sj["end"] - sj["start"] + (XFADE if j < len(shots) - 1 else 0)
            return camera_frame(bigs[j], sj["move"], (tt - sj["start"]) / dur)
        frame = render(k, t)
        if k > 0 and t < s["start"] + XFADE:
            prev = render(k - 1, t)
            frame = Image.blend(prev, frame, ease((t - s["start"]) / XFADE))
        frame = frame.convert("RGBA")
        for c, layer in caps:
            a = alpha_at(t, c["start"], c["end"])
            if a > 0:
                if a < 1:
                    lay = layer.copy()
                    lay.putalpha(lay.getchannel("A").point(lambda v: int(v * a)))
                else:
                    lay = layer
                frame.alpha_composite(lay)
        if t < 0.4:                       # 첫 0.4초 검정에서 열기
            frame = Image.blend(Image.new("RGBA", (W, H), (0, 0, 0, 255)), frame, t / 0.4)
        p.stdin.write(frame.convert("RGB").tobytes())
    p.stdin.close()
    p.wait()
    if p.returncode:
        sys.exit(p.returncode)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
