"""Gera o ícone do app (build/icon.png e assets/icon.png). Uso: python3 scripts/make-icon.py"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
S = 1024
SS = 4  # supersampling para bordas suaves
W = S * SS

grad = Image.new("RGBA", (W, W))
c1, c2, c3 = (124, 92, 255), (155, 92, 255), (255, 79, 139)
px = grad.load()
small = Image.new("RGBA", (256, 256))
sp = small.load()
for y in range(256):
    for x in range(256):
        t = (x + y) / 510
        if t < 0.55:
            k = t / 0.55
            c = tuple(int(c1[i] + (c2[i] - c1[i]) * k) for i in range(3))
        else:
            k = (t - 0.55) / 0.45
            c = tuple(int(c2[i] + (c3[i] - c2[i]) * k) for i in range(3))
        sp[x, y] = c + (255,)
grad = small.resize((W, W), Image.BICUBIC)

mask = Image.new("L", (W, W), 0)
md = ImageDraw.Draw(mask)
margin = int(W * 0.06)
md.rounded_rectangle([margin, margin, W - margin, W - margin], radius=int(W * 0.22), fill=255)

icon = Image.new("RGBA", (W, W), (0, 0, 0, 0))
icon.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(icon)
white = (255, 255, 255, 255)
cx = W // 2
stroke = int(W * 0.085)
def stroke_line(a, b):
    d.line([a, b], fill=white, width=stroke)
    for x, y in (a, b):
        d.ellipse([x - stroke // 2, y - stroke // 2, x + stroke // 2, y + stroke // 2], fill=white)

# seta para baixo: haste + "V" com pontas arredondadas
tip = (cx, int(W * 0.62))
stroke_line((cx, int(W * 0.22)), tip)
arm = int(W * 0.19)
stroke_line((cx - arm, tip[1] - arm), tip)
stroke_line((cx + arm, tip[1] - arm), tip)
# base (bandeja)
by = int(W * 0.77)
d.rounded_rectangle([int(W * 0.25), by - stroke // 2, int(W * 0.75), by + stroke // 2], radius=stroke // 2, fill=white)

icon = icon.resize((S, S), Image.LANCZOS)
icon.save(ROOT / "build" / "icon.png")
icon.resize((512, 512), Image.LANCZOS).save(ROOT / "assets" / "icon.png")
print("ok")
