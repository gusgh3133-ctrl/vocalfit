"""앱 아이콘과 시작 화면 만들기 (흰 바탕 앱에 맞춘 버전).

  python3 scripts/make-icons.py A|B|C|D   아이콘(고른 시안)과 시작 화면을 모두 다시 만듦
  python3 scripts/make-icons.py --splash  시작 화면만 다시 만듦 (아이콘은 그대로)
  python3 scripts/make-icons.py --notif   안드로이드 알림 아이콘(흰색 V 파형)만 다시 만듦

시안: A 흰 바탕+남색 파형 / B 남색 바탕+흰 파형 / C 연한 바탕+남색 원 안 흰 파형
      D 남색 바탕+파형으로 만든 V (12-24 케이 선택, 지금 아이콘)
시작 화면은 남색(#07162b, 앱 위쪽 바와 같은 색) 가운데에 아이콘 D의 V 파형 (12-24 케이 선택 A).
"""
import os, sys
from PIL import Image, ImageDraw

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAVY = (15, 47, 87); NAVY2 = (18, 54, 99); SKY = (169, 209, 247); MID = (70, 140, 214)
WHITE = (255, 255, 255); APPBG = (244, 246, 249)
BARS = [0.18, 0.36, 0.62, 0.30, 0.82, 0.52, 0.30]  # 홈페이지 머리글의 파형 모양을 단순화

def draw_bars(d, S, color, scale=0.56, accent=None, accent_i=4):
    n = len(BARS); area = S * scale; bw = area / (n * 1.9); gap = (area - n * bw) / (n - 1); x0 = (S - area) / 2
    for i, h in enumerate(BARS):
        bh = area * h; x = x0 + i * (bw + gap); y = (S - bh) / 2
        d.rounded_rectangle([x, y, x + bw, y + bh], radius=bw / 2, fill=accent if (accent and i == accent_i) else color)

def draw_vwave(d, S, inner=1.0):
    """D: 막대 7개의 가운데가 V 모양을 따라 내려감 (가운데 막대만 하늘색)"""
    n = 7; w = S * 0.60 * inner; L = (S - w) / 2; depth = S * 0.40 * inner; seg = S * 0.22 * inner
    bw = w / (n * 1.55); gap = (w - n * bw) / (n - 1)
    pts = [(L + bw / 2 + i * (bw + gap), depth * (1 - abs(i - (n - 1) / 2) / ((n - 1) / 2))) for i in range(n)]
    lo = min(y for _, y in pts) - seg / 2; hi = max(y for _, y in pts) + seg / 2; off = S / 2 - (lo + hi) / 2
    for i, (xc, y) in enumerate(pts):
        y += off
        d.rounded_rectangle([xc - bw / 2, y - seg / 2, xc + bw / 2, y + seg / 2], radius=bw / 2, fill=SKY if i == n // 2 else WHITE)

def background(style, S):
    if style == 'D':
        g = Image.new('RGB', (1, 2)); g.putpixel((0, 0), (22, 60, 110)); g.putpixel((0, 1), (7, 22, 43))
        return g.resize((S, S), Image.BILINEAR).convert('RGBA')
    if style == 'A': return Image.new('RGBA', (S, S), WHITE + (255,))
    if style == 'B':
        g = Image.new('RGB', (1, 2)); g.putpixel((0, 0), NAVY2); g.putpixel((0, 1), NAVY)
        return g.resize((S, S), Image.BILINEAR).convert('RGBA')
    return Image.new('RGBA', (S, S), APPBG + (255,))

def icon(style, size, transparent=False, inner=1.0):
    """transparent=True: 안드로이드 적응형 아이콘 전경 (바탕 없이 가운데 그림만)"""
    ss = 4; S = size * ss
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)) if transparent else background(style, S)
    d = ImageDraw.Draw(im)
    if style == 'A':
        draw_bars(d, S, NAVY, 0.56 * inner, accent=MID)
    elif style == 'B':
        draw_bars(d, S, WHITE, 0.56 * inner, accent=SKY)
    elif style == 'D':
        draw_vwave(d, S, inner)
    else:
        r = S * 0.40 * inner; d.ellipse([S / 2 - r, S / 2 - r, S / 2 + r, S / 2 + r], fill=NAVY)
        draw_bars(d, S, WHITE, 0.44 * inner, accent=SKY)
    return im.resize((size, size), Image.LANCZOS)

SPLASH_BG = (7, 22, 43)  # #07162b

def splash_mark(size):
    """아이콘 D와 같은 V 파형 (흰 막대 + 가운데 하늘색), 바탕 없이"""
    ss = 4; S = size * ss
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); draw_vwave(ImageDraw.Draw(im), S, 1.0)
    return im.resize((size, size), Image.LANCZOS)

def save(im, rel):
    p = os.path.join(APP, rel); os.makedirs(os.path.dirname(p), exist_ok=True); im.save(p)

def make_splash():
    def splash(w, h):
        im = Image.new('RGB', (w, h), SPLASH_BG)
        m = splash_mark(min(w, h) // 4)
        im.paste(m, ((w - m.width) // 2, (h - m.height) // 2), m)
        return im
    for root, _, files in os.walk(os.path.join(APP, 'android/app/src/main/res')):
        for fn in files:
            if fn == 'splash.png':
                p = os.path.join(root, fn); w, h = Image.open(p).size; splash(w, h).save(p)
    d = os.path.join(APP, 'ios/App/App/Assets.xcassets/Splash.imageset')
    for fn in os.listdir(d):
        if fn.endswith('.png'): splash(2732, 2732).save(os.path.join(d, fn))

def make_notif():
    """안드로이드 상단 알림 아이콘: 흰색 한 가지 색 + 투명 바탕이어야 해요 (안 그러면 흰 네모로 보임)"""
    for dn, f in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
        s = round(24 * f); ss = 4; S = s * ss
        im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        n = 7; w = S * 0.86; L = (S - w) / 2; depth = S * 0.50; seg = S * 0.30
        bw = w / (n * 1.45); gap = (w - n * bw) / (n - 1)
        pts = [(L + bw / 2 + i * (bw + gap), depth * (1 - abs(i - 3) / 3)) for i in range(n)]
        lo = min(y for _, y in pts) - seg / 2; hi = max(y for _, y in pts) + seg / 2; off = S / 2 - (lo + hi) / 2
        for xc, y in pts:
            y += off; d.rounded_rectangle([xc - bw / 2, y - seg / 2, xc + bw / 2, y + seg / 2], radius=bw / 2, fill=WHITE + (255,))
        save(im.resize((s, s), Image.LANCZOS), f'android/app/src/main/res/drawable-{dn}/ic_stat_vocalfit.png')

def make_icons(style):
    big = icon(style, 1024)
    save(big, 'resources/icon.png')
    save(big.convert('RGB'), 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')  # iOS는 투명 금지
    dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for dn, f in dens.items():
        s = round(48 * f)
        save(icon(style, s), f'android/app/src/main/res/mipmap-{dn}/ic_launcher.png')
        rnd = icon(style, s)
        m = Image.new('L', (s * 4, s * 4), 0); ImageDraw.Draw(m).ellipse([0, 0, s * 4 - 1, s * 4 - 1], fill=255)
        rnd.putalpha(m.resize((s, s), Image.LANCZOS))
        save(rnd, f'android/app/src/main/res/mipmap-{dn}/ic_launcher_round.png')
        fg = round(108 * f)  # 적응형 아이콘 전경: 가운데 66%만 보임
        save(icon(style, fg, transparent=True, inner=0.66), f'android/app/src/main/res/mipmap-{dn}/ic_launcher_foreground.png')
    bg = {'A': '#FFFFFF', 'B': '#0F2F57', 'C': '#F4F6F9', 'D': '#0E294C'}[style]
    open(os.path.join(APP, 'android/app/src/main/res/values/ic_launcher_background.xml'), 'w').write(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">' + bg + '</color>\n</resources>\n')

if __name__ == '__main__':
    arg = (sys.argv[1] if len(sys.argv) > 1 else '').strip()
    if arg == '--splash':
        make_splash(); print('splash ok')
    elif arg == '--notif':
        make_notif(); print('notif ok')
    elif arg in ('A', 'B', 'C', 'D'):
        make_icons(arg); make_splash(); make_notif(); print('icons ok:', arg)
    else:
        print(__doc__); sys.exit(1)
