from pathlib import Path
from functools import lru_cache
import argparse, hashlib, json, math, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/media'
CAP = OUT / 'captures'
W, H, FPS, DURATION = 1080, 1920, 30, 28
PAPER, INK, RED, CORAL = '#ffffff', '#121212', '#b62324', '#ef6961'
OUT.mkdir(parents=True, exist_ok=True)
face = TTFont(ROOT / 'public/fonts/manrope.woff2')
face.flavor = None
face.save(OUT / 'manrope.ttf')


@lru_cache(None)
def font(size, weight=600):
    value = ImageFont.truetype(str(OUT / 'manrope.ttf'), int(size))
    value.set_variation_by_axes([weight])
    return value


def ease(value):
    return 1 - (1 - min(1, max(0, value))) ** 4


@lru_cache(None)
def shot(name):
    return Image.open(CAP / f'{name}.png').convert('RGBA')


@lru_cache(None)
def lettering(label, size, fill, weight):
    face = font(size, weight)
    bounds = face.getbbox(label)
    layer = Image.new('RGBA', (bounds[2] + 10, bounds[3] + 12))
    ImageDraw.Draw(layer).text((3, 0), label, font=face, fill=fill)
    return layer


def text(im, label, x, y, size, fill=INK, weight=600):
    im.alpha_composite(lettering(label, size, fill, weight), (round(x), round(y)))


def enter(im, label, x, y, size, local, fill=INK, weight=600, delay=0):
    progress = ease((local - delay) / .55)
    if progress <= 0:
        return
    layer = lettering(label, size, fill, weight)
    mask = layer.copy()
    mask.putalpha(layer.getchannel('A').point(lambda value: round(value * progress)))
    im.alpha_composite(mask, (round(x), round(y + 32 * (1 - progress))))


def type_on(im, label, x, y, size, local, fill=INK, weight=500):
    progress = max(0, local) / .065
    count = min(len(label), math.floor(progress))
    if count:
        text(im, label[:count], x, y, size, fill, weight)
    if count < len(label):
        face = font(size, weight)
        cursor = face.getlength(label[:count])
        layer = lettering(label[count], size, fill, weight).copy()
        layer.putalpha(layer.getchannel('A').point(lambda value: round(value * ease(progress - count))))
        im.alpha_composite(layer, (round(x + cursor), round(y)))


def place(im, name, box, zoom=1, position=(.5, .5), cover=False, opacity=1):
    src = shot(name)
    x, y, width, height = map(round, box)
    scale = (max if cover else min)(width / src.width, height / src.height) * zoom
    image = src.resize((round(src.width * scale), round(src.height * scale)), Image.Resampling.LANCZOS)
    panel = Image.new('RGBA', (width, height))
    panel.alpha_composite(image, (round((width - image.width) * position[0]), round((height - image.height) * position[1])))
    if opacity < 1:
        panel.putalpha(panel.getchannel('A').point(lambda value: round(value * opacity)))
    im.alpha_composite(panel, (x, y))


def rule(im, y, local, fill=RED):
    ImageDraw.Draw(im).line((75, y, 75 + 930 * ease(local / .5), y), fill=fill, width=2)


def arrow(im, x, y, fill=RED):
    draw = ImageDraw.Draw(im)
    draw.line((x, y + 38, x + 38, y), fill=fill, width=4)
    draw.line((x, y, x + 38, y, x + 38, y + 38), fill=fill, width=4)


def frame(t):
    im = Image.new('RGBA', (W, H), PAPER)
    if t < 2:
        type_on(im, 'A little', 75, 476, 139, t, INK, 450)
        enter(im, 'tap.', 57, 694, 346, t, RED, 750, .48)
        rule(im, 1225, t - .7)
        text(im, 'monotap.', 75, 1342, 44, INK, 600)
    elif t < 4:
        local = t - 2
        im = Image.new('RGBA', (W, H), RED)
        enter(im, 'One tap.', 70, 330, 172, local, PAPER, 600)
        place(im, 'ad-call-button-light', (75, 818 + 34 * (1 - ease(local / .5)), 930, 270), zoom=1.035 - .035 * ease(local / .5))
        rule(im, 1246, local, PAPER)
        text(im, 'You confirm the call.', 75, 1350, 40, PAPER, 450)
    elif t < 7:
        local = t - 4
        enter(im, 'Your people.', 75, 200, 115, local, INK, 500)
        choices = ['ad-circle-family', 'ad-circle-friend', 'ad-circle-your-person']
        index = min(2, int(local))
        place(im, choices[index], (75, 502, 930, 1134))
        if index and local % 1 < .12:
            place(im, choices[index - 1], (75, 502, 930, 1134), opacity=1 - ease((local % 1) / .12))
        text(im, 'Choose someone you trust.', 75, 1745, 38, INK, 450)
    elif t < 10:
        local = t - 7
        im = Image.new('RGBA', (W, H), INK)
        enter(im, 'Within reach.', 75, 210, 118, local, PAPER, 500)
        place(im, 'ad-call-panel-dark', (75, 500, 930, 1100), zoom=1 + .018 * ease(local / 3))
        rule(im, 1686, local, CORAL)
        text(im, 'Your person. Right here.', 75, 1770, 38, PAPER, 450)
    elif t < 12:
        local = t - 10
        beat = min(3, int(local / .5))
        names = ['ad-call-button-light', 'ad-circle-connected', 'ad-call-button-dark', 'ad-contacts-light']
        labels = ['Tap.', 'A familiar voice.', 'Close.', 'Your circle.']
        dark = beat == 2
        im = Image.new('RGBA', (W, H), '#333333' if dark else RED if beat == 0 else PAPER)
        foreground = PAPER if dark or beat == 0 else INK
        if beat in [0, 2]:
            place(im, names[beat], (44, 742, 992, 310), zoom=1.04 - .04 * ease((local % .5) / .5))
        elif beat == 3:
            place(im, names[beat], (75, 620, 930, 620), cover=True, position=(.5, 0))
        else:
            place(im, names[beat], (75, 490, 930, 940))
        text(im, labels[beat], 75, 1520, 108 if beat != 1 else 94, foreground, 600)
    elif t < 15:
        local = t - 12
        enter(im, 'Your circle.', 75, 185, 129, local, INK, 500)
        rule(im, 424, local)
        place(im, 'ad-contacts-light', (75, 550 + 24 * (1 - ease(local / .5)), 930, 1112), cover=True, position=(.5, 0))
        text(im, 'Keep a few people close.', 75, 1753, 38, INK, 450)
    elif t < 18:
        local = t - 15
        im = Image.new('RGBA', (W, H), '#181818')
        enter(im, 'On your', 75, 242, 127, local, PAPER, 450)
        enter(im, 'device.', 75, 400, 154, local, CORAL, 550, .12)
        place(im, 'ad-ledger', (75, 813, 930, 804))
        text(im, 'No contact upload.', 75, 1753, 39, PAPER, 450)
    elif t < 21:
        local = t - 18
        enter(im, 'Help knows', 75, 200, 122, local, INK, 450)
        enter(im, 'where.', 75, 370, 164, local, RED, 550, .1)
        if local < 1.35:
            place(im, 'ad-location-map', (75, 675 + 24 * (1 - ease(local / .5)), 930, 755), zoom=1 + .018 * ease(local / 1.35))
        else:
            place(im, 'ad-location', (75, 650 + 24 * (1 - ease((local - 1.35) / .35)), 930, 870))
        rule(im, 1660, local)
        text(im, 'Share location when calling.', 75, 1753, 37, INK, 450)
    elif t < 24:
        local = t - 21
        enter(im, 'Your colors.', 75, 200, 115, local, INK, 500)
        names = ['ad-theme-sti', 'ad-theme-red', 'ad-theme-mono']
        index = min(2, int(local))
        place(im, names[index], (75, 555, 930, 1040))
        text(im, 'A familiar app. Your way.', 75, 1753, 39, INK, 450)
    elif t < 26:
        local = t - 24
        im = Image.new('RGBA', (W, H), INK)
        enter(im, 'Your person.', 75, 604, 120, local, PAPER, 450)
        enter(im, 'One tap away.', 75, 787, 117, local, CORAL, 500, .12)
        rule(im, 1205, local, CORAL)
    else:
        local = t - 26
        place(im, 'ad-logo', (75, 385, 164, 164), opacity=ease(local / .3))
        enter(im, 'monotap.', 63, 658, 188, local, INK, 650)
        rule(im, 1038, local)
        text(im, 'Keep your people close.', 75, 1140, 45, INK, 450)
        text(im, 'monotapv2.pages.dev', 75, 1506, 41, INK, 500)
        arrow(im, 941, 1518)
    return im.convert('RGB')


def sound():
    rate = 48000
    count = rate * DURATION
    mix = np.zeros(count)
    rng = np.random.default_rng(23)

    def add(start, value):
        index = round(start * rate)
        if index < 0:
            value, index = value[-index:], 0
        length = min(len(value), count - index)
        if length > 0:
            mix[index:index + length] += value[:length]

    for beat, start in enumerate(np.arange(0, DURATION, .5)):
        if 24 <= start < 26:
            continue
        clock = np.arange(round(.27 * rate)) / rate
        kick = np.sin(2 * np.pi * (46 * clock + 1.5 * (1 - np.exp(-clock * 50)))) * np.exp(-clock * 20)
        add(start, kick * (.32 if start >= 26 else .52))
        if beat % 2 and start < 24:
            clock = np.arange(round(.14 * rate)) / rate
            noise = rng.normal(0, 1, len(clock))
            add(start, (noise * .11 + np.sin(2 * np.pi * 180 * clock) * .15) * np.exp(-clock * 34))
        if 4 <= start < 24:
            clock = np.arange(round(.35 * rate)) / rate
            note = [65.41, 65.41, 87.31, 73.42, 65.41, 98, 87.31, 73.42][beat % 8]
            bass = (np.sin(2 * np.pi * note * clock) + .12 * np.sin(4 * np.pi * note * clock)) * np.exp(-clock * 9)
            add(start, bass * .24)
    for beat, start in enumerate(np.arange(2, 24, .25)):
        clock = np.arange(round(.04 * rate)) / rate
        noise = rng.normal(0, 1, len(clock))
        high = noise - np.roll(noise, 1)
        add(start, high * np.exp(-clock * 115) * (.035 if beat % 2 else .05))
    for start in [0, 4, 7, 12, 15, 18, 21, 24, 26]:
        quiet = start == 24
        clock = np.arange(round((2.1 if quiet else 1.2) * rate)) / rate
        chord = sum(np.sin(2 * np.pi * note * clock) for note in [130.81, 164.81, 196]) / 3
        envelope = np.minimum(1, clock / .04) * np.exp(-clock * (.7 if quiet else 2.8))
        add(start, chord * envelope * (.19 if quiet else .14))
    for cut in [2, 4, 7, 10, 12, 15, 18, 21, 24, 26]:
        clock = np.arange(round(.18 * rate)) / rate
        add(cut - .13, rng.normal(0, 1, len(clock)) * np.sin(np.pi * clock / .18) ** 2 * .02)
    clock = np.arange(count) / rate
    mix *= np.minimum(1, clock / .01) * np.minimum(1, (DURATION - clock) / .5)
    mix *= .88 / max(.88, np.max(np.abs(mix)))
    stereo = np.column_stack([mix, np.roll(mix, 7) * .985])
    destination = OUT / 'monotap-ad-v4-soundtrack.wav'
    with wave.open(str(destination), 'wb') as stream:
        stream.setnchannels(2)
        stream.setsampwidth(2)
        stream.setframerate(rate)
        stream.writeframes((np.clip(stereo, -1, 1) * 32767).astype(np.int16).tobytes())
    return destination


def contact_sheet():
    moments = [1.65, 3.2, 5.35, 8.5, 10.65, 13.8, 16.5, 18.8, 19.5, 22.4, 24.9, 27.7]
    sheet = Image.new('RGB', (270 * 4, 480 * 3), PAPER)
    for index, moment in enumerate(moments):
        image = frame(moment)
        image.save(OUT / f'ad-v4-scene-{index + 1}.png')
        sheet.paste(image.resize((270, 480), Image.Resampling.LANCZOS), ((index % 4) * 270, (index // 4) * 480))
    sheet.save(OUT / 'ad-v4-contact-sheet.png')
    frame(27.7).save(OUT / 'ad-v4-poster.png')


def render():
    track = sound()
    encoder = imageio_ffmpeg.get_ffmpeg_exe()
    destination = OUT / 'monotap-ad-v4.mp4'
    command = [encoder, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(track), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', 'loudnorm=I=-16:TP=-1:LRA=9', '-movflags', '+faststart', '-t', str(DURATION), str(destination)]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    for index in range(FPS * DURATION):
        process.stdin.write(frame(index / FPS).tobytes())
        if index % (FPS * 3) == 0:
            print(f'ad v4: {index / FPS:.0f}/{DURATION}s', flush=True)
    process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError('Ad encoding failed')
    subprocess.run([encoder, '-v', 'error', '-i', str(destination), '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], check=True)
    sources = ['ad-call-button-light', 'ad-call-button-dark', 'ad-call-panel-dark', 'ad-circle-family', 'ad-circle-friend', 'ad-circle-your-person', 'ad-circle-connected', 'ad-contacts-light', 'ad-ledger', 'ad-logo', 'ad-location-map', 'ad-location', 'ad-theme-sti', 'ad-theme-red', 'ad-theme-mono']
    manifest = json.loads((CAP / 'capture-manifest.json').read_text())
    metadata = {'file': destination.name, 'width': W, 'height': H, 'fps': FPS, 'frames': FPS * DURATION, 'durationSeconds': DURATION, 'video': 'H264 High yuv420p CRF17', 'audio': 'AAC stereo 48000Hz 192kbps', 'soundtrack': 'Original local synthesis, 120BPM; quiet hold at20–22s', 'palette': [PAPER, INK, RED, CORAL], 'capturedAt': manifest['capturedAt'], 'sourceHashes': {name: hashlib.sha256((CAP / f'{name}.png').read_bytes()).hexdigest() for name in sources}, 'bytes': destination.stat().st_size, 'fullAudioVideoDecode': True, 'websitePublished': False}
    metadata['soundtrack'] = 'Original local synthesis, 120 BPM; quiet hold at 24–26s'
    metadata['voiceover'] = False
    (OUT / 'ad-v4-metadata.json').write_text(json.dumps(metadata, indent=2))
    print(json.dumps(metadata), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview-only', action='store_true')
    arguments = parser.parse_args()
    contact_sheet()
    if not arguments.preview_only:
        render()
