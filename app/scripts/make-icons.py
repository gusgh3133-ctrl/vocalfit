"""임시 앱 아이콘·시작 화면 만들기 (남색 바탕 + 하늘색 소리 파형).
정식 로고가 정해지면 resources/icon.png를 바꾸고 다시 실행하면 됨."""
import os, sys
from PIL import Image, ImageDraw

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAVY = (7, 22, 43, 255)
SKY = (169, 209, 247, 255)
BARS = [0.18, 0.36, 0.62, 0.30, 0.82, 0.52, 0.30]  # 홈페이지 머리글의 파형 모양을 단순화

def mark(size, scale=1.0, bg=NAVY):
    ss = 4
    S = size * ss
    im = Image.new('RGBA', (S, S), bg)
    d = ImageDraw.Draw(im)
    n = len(BARS)
    area = S * 0.56 * scale
    bw = area / (n * 1.9)
    gap = (area - n * bw) / (n - 1)
    x0 = (S - area) / 2
    for i, h in enumerate(BARS):
        bh = area * h
        x = x0 + i * (bw + gap)
        y = (S - bh) / 2
        d.rounded_rectangle([x, y, x + bw, y + bh], radius=bw / 2, fill=SKY)
    return im.resize((size, size), Image.LANCZOS)

def save(im, rel):
    p = os.path.join(APP, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p)

icon = mark(1024)
save(icon, 'resources/icon.png')
save(icon.convert('RGB'), 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for d, f in dens.items():
    s = round(48 * f)
    save(mark(s), f'android/app/src/main/res/mipmap-{d}/ic_launcher.png')
    rnd = mark(s)
    m = Image.new('L', (s * 4, s * 4), 0); ImageDraw.Draw(m).ellipse([0, 0, s * 4 - 1, s * 4 - 1], fill=255)
    rnd.putalpha(m.resize((s, s), Image.LANCZOS))
    save(rnd, f'android/app/src/main/res/mipmap-{d}/ic_launcher_round.png')
    fg = round(108 * f)  # 적응형 아이콘 전경: 가운데 66%만 보임
    save(mark(fg, scale=0.62, bg=(0, 0, 0, 0)), f'android/app/src/main/res/mipmap-{d}/ic_launcher_foreground.png')

def splash(w, h):
    im = Image.new('RGB', (w, h), NAVY[:3])
    m = mark(min(w, h) // 3, bg=(0, 0, 0, 0))
    im.paste(m, ((w - m.width) // 2, (h - m.height) // 2), m)
    return im

for root, _, files in os.walk(os.path.join(APP, 'android/app/src/main/res')):
    for fn in files:
        if fn == 'splash.png':
            p = os.path.join(root, fn)
            w, h = Image.open(p).size
            splash(w, h).save(p)
for fn in os.listdir(os.path.join(APP, 'ios/App/App/Assets.xcassets/Splash.imageset')):
    if fn.endswith('.png'):
        splash(2732, 2732).save(os.path.join(APP, 'ios/App/App/Assets.xcassets/Splash.imageset', fn))

bgxml = os.path.join(APP, 'android/app/src/main/res/values/ic_launcher_background.xml')
open(bgxml, 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#07162B</color>\n</resources>\n')
print('icons ok')
