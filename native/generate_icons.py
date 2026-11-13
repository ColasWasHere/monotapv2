"""Rebuild Monotap's raster icons from its simple, scalable mark (Pillow)."""
from pathlib import Path
from math import cos, sin, pi
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
GREEN = '#427B54'
CREAM = '#F5F5F0'
SCALE = 4


def mark(size=512, background=GREEN, rounded=False):
    canvas = Image.new('RGBA', (512 * SCALE, 512 * SCALE), background)
    draw = ImageDraw.Draw(canvas)
    if rounded:
        canvas = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(canvas)
        draw.rounded_rectangle((0, 0, 512 * SCALE, 512 * SCALE), 120 * SCALE, fill=GREEN)
    for x, y in [(150, 212), (226, 224), (302, 235)]:
        points = [(x, 290), (x, y)]
        points += [(x + 38 + 38 * cos(pi + pi * i / 60), y + 38 * sin(pi + pi * i / 60)) for i in range(61)]
        points += [(x + 76, 290)]
        scaled = [(round(a * SCALE), round(b * SCALE)) for a, b in points]
        draw.line(scaled, fill=CREAM, width=27 * SCALE, joint='curve')
        for a, b in [points[0], points[-1]]:
            draw.ellipse(((a - 13.5) * SCALE, (b - 13.5) * SCALE, (a + 13.5) * SCALE, (b + 13.5) * SCALE), fill=CREAM)
    draw.ellipse((241 * SCALE, 333 * SCALE, 271 * SCALE, 363 * SCALE), fill='#EAF0DD')
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def save(image, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)


for size in [192, 512]:
    save(mark(size, rounded=True), ROOT / f'public/icons/icon-{size}.png')
save(mark(512), ROOT / 'public/icons/maskable-512.png')
save(mark(1024).convert('RGB'), ROOT / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')

for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    folder = ROOT / f'android/app/src/main/res/mipmap-{density}'
    save(mark(size), folder / 'ic_launcher.png')
    save(mark(size, rounded=True), folder / 'ic_launcher_round.png')
    # The glyph fits within Android's adaptive icon safe zone.
    save(mark(round(size * 108 / 48), background=(0, 0, 0, 0)), folder / 'ic_launcher_foreground.png')

for path in (ROOT / 'android/app/src/main/res').glob('drawable*/splash.png'):
    with Image.open(path) as original:
        splash = Image.new('RGB', original.size, '#f5f7f6')
    icon = mark(max(48, round(min(splash.size) * 0.18)), rounded=True)
    splash.paste(icon, ((splash.width - icon.width) // 2, (splash.height - icon.height) // 2), icon)
    save(splash, path)

for path in (ROOT / 'ios/App/App/Assets.xcassets/Splash.imageset').glob('*.png'):
    splash = Image.new('RGB', (2732, 2732), '#f5f7f6')
    icon = mark(320, rounded=True)
    splash.paste(icon, ((2732 - 320) // 2, (2732 - 320) // 2), icon)
    save(splash, path)

print('Generated web, Android, and iOS icons and splash assets.')
