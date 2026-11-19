from pathlib import Path
from functools import lru_cache
import argparse
import hashlib
import json
import subprocess
import shutil
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/media'
CAP = OUT / 'captures'
W, H = 1920, 1080
FPS = 30
PAPER = '#ffffff'
INK = '#161616'
RED = '#b62324'
MUTED = '#666666'
LINE = '#dedede'
STEPS = [
    (4, 'Monotap.\nA quick guide.', 'Set up your account, save a trusted contact, and learn how to call.', 'landing-desktop-light'),
    (6, 'Create your\naccount.', 'Enter your name, grade/year, and section. Use a school email or Gmail, then choose a password.', 'signup'),
    (5, 'Verify your\nemail.', 'Open Outlook or Gmail. Enter the six-digit code, then choose Verify & continue.', 'signup-verify'),
    (6, 'Add your\ncontact.', 'Save a trusted person’s name and phone number. Check the number before continuing.', 'editor'),
    (7, 'Share your\nlocation.', 'Choose whether to allow location. Monitoring receives a report when you open the dialer.', 'call-location'),
    (6, 'Tap Call.\nThen confirm.', 'Monotap opens your phone’s dialer. Confirm the actual call on your phone.', 'call-panel'),
    (7, 'Review call\nlocations.', 'Monitoring accounts review locations and records. Administrators can also grant calls by account email.', 'monitor-locations'),
    (6, 'Choose your\naccess.', 'Free: 2 uses. Pro: 10. Ultra: 30. Uses refresh after 24 hours. Admins can grant extra calls.', 'plans'),
    (5, 'Choose your\ncolors.', 'Pro and Ultra unlock all palettes. Themes apply across the website and app on this device.', 'themes'),
    (6, 'Install\nMonotap.', 'Android: install the APK. On iPhone, open Safari, choose Share, then Add to Home Screen.', 'install'),
]
DURATION = sum(step[0] for step in STEPS)
OUT.mkdir(parents=True, exist_ok=True)
source = TTFont(ROOT / 'public/fonts/manrope.woff2')
source.flavor = None
source.save(OUT / 'walkthrough-manrope.ttf')


@lru_cache(None)
def font(size, weight=550):
    value = ImageFont.truetype(str(OUT / 'walkthrough-manrope.ttf'), size)
    value.set_variation_by_axes([weight])
    return value


@lru_cache(None)
def asset(name):
    with Image.open(CAP / f'{name}.png') as image:
        return image.convert('RGBA')


def text(draw, xy, label, size, fill=INK, weight=550, anchor=None):
    draw.text(xy, label, fill=fill, font=font(size, weight), anchor=anchor, spacing=12)


def wrap(label, width, size):
    draw = ImageDraw.Draw(Image.new('RGB', (1, 1)))
    lines, line = [], ''
    for word in label.split():
        candidate = f'{line} {word}'.strip()
        if line and draw.textlength(candidate, font=font(size)) > width:
            lines.append(line)
            line = word
        else:
            line = candidate
    return '\n'.join(lines + [line])


@lru_cache(None)
def fitted(name, width, height):
    image = asset(name)
    scale = min(width / image.width, height / image.height)
    return image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)


def panel(canvas, name, box):
    x, y, width, height = box
    image = fitted(name, width, height)
    at = (round(x + (width - image.width) / 2), round(y + (height - image.height) / 2))
    canvas.alpha_composite(image, at)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((at[0], at[1], at[0] + image.width, at[1] + image.height), outline=LINE, width=1)


def scene(t):
    canvas = Image.new('RGBA', (W, H), PAPER)
    draw = ImageDraw.Draw(canvas)
    icon = fitted('ad-logo', 54, 54)
    canvas.alpha_composite(icon, (72, 47))
    text(draw, (145, 50), 'monotap.', 36, weight=650)
    text(draw, (1848, 68), 'MONOTAP · TEXT GUIDE', 18, fill=MUTED, anchor='ra')
    draw.line((72, 132, 1848, 132), fill=LINE, width=1)
    start = 0
    for index, step in enumerate(STEPS):
        if t < start + step[0]:
            break
        start += step[0]
    duration, title, caption, shot = step
    local = t - start
    arrival = 1 - (1 - min(1, local / .6)) ** 3
    opacity = min(1, local / .2, max(0, (duration - local) / .2))
    layer = Image.new('RGBA', canvas.size)
    draw = ImageDraw.Draw(layer)
    x = 72 + round((1 - arrival) * 12)
    text(draw, (x, 238), 'GET STARTED' if index == 0 else f'{index:02d} / {len(STEPS) - 1:02d}', 23, fill=RED, weight=650)
    text(draw, (x, 309), title, 72, weight=550)
    text(draw, (x, 530), wrap(caption, 540, 32), 32, fill=MUTED)
    if index == 4:
        text(draw, (x, 820), 'Calling works if you decline location.', 25, fill=RED, weight=650)
    elif index == 5:
        text(draw, (x, 820), 'You confirm the call.', 25, fill=RED, weight=650)
    panel(layer, shot, (744, 202 + round((1 - arrival) * 10), 1104, 734))
    if opacity < 1:
        layer.putalpha(layer.getchannel('A').point(lambda value: round(value * opacity)))
    canvas.alpha_composite(layer)
    draw = ImageDraw.Draw(canvas)
    draw.line((72, 996, 1848, 996), fill=LINE, width=2)
    draw.line((72, 996, 72 + 1776 * t / DURATION, 996), fill=RED, width=3)
    text(draw, (72, 1021), 'Sample contacts. No calls are placed.', 18, fill=MUTED)
    text(draw, (1848, 1021), f'{int(t):02d} / {DURATION:02d}', 18, fill=MUTED, anchor='ra')
    return canvas.convert('RGB')


def soundtrack():
    rate = 48000
    count = DURATION * rate
    track = np.zeros(count, dtype=np.float64)
    chords = [[130.81, 164.81, 196], [110, 130.81, 164.81], [87.31, 110, 130.81], [98, 123.47, 146.83]]
    for start in range(0, DURATION, 6):
        length = min(6, DURATION - start)
        clock = np.arange(length * rate) / rate
        envelope = np.minimum(1, clock / 1.2) * np.minimum(1, (length - clock) / 1.2)
        pad = sum(np.sin(2 * np.pi * tone * clock) for tone in chords[(start // 6) % 4]) / 3
        track[start * rate:(start + length) * rate] += pad * envelope * .028
    start = 0
    for index, step in enumerate(STEPS):
        clock = np.arange(round(.22 * rate)) / rate
        notes = [523.25, 659.25] if index else [392, 523.25]
        cue = sum(np.sin(2 * np.pi * note * clock) for note in notes) / 2
        cue *= np.minimum(1, clock / .006) * np.exp(-clock * 24)
        offset = round((start + .15) * rate)
        track[offset:offset + len(cue)] += cue * .09
        start += step[0]
    clock = np.arange(count) / rate
    track *= np.minimum(1, clock / .25) * np.minimum(1, (DURATION - clock) / .8)
    stereo = np.column_stack([track, track])
    path = OUT / 'tutorial-soundtrack.wav'
    with wave.open(str(path), 'wb') as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(rate)
        output.writeframes((np.clip(stereo, -.95, .95) * 32767).astype(np.int16).tobytes())
    return path


def timestamp(seconds):
    return f'00:{int(seconds // 60):02d}:{seconds % 60:06.3f}'


def captions():
    lines, start = ['WEBVTT', ''], 0
    for duration, _, caption, _ in STEPS:
        lines.extend([f'{timestamp(start + .2)} --> {timestamp(start + duration - .2)}', caption, ''])
        start += duration
    (OUT / 'monotap-walkthrough.vtt').write_text('\n'.join(lines), encoding='utf-8')


def previews():
    starts = np.cumsum([0] + [step[0] for step in STEPS[:-1]])
    frames = [scene(float(start) + duration / 2) for start, (duration, _, _, _) in zip(starts, STEPS)]
    contact = Image.new('RGB', (1920, 1440), PAPER)
    for index, image in enumerate(frames):
        image.save(OUT / f'tutorial-scene-{index + 1}.png')
        contact.paste(image.resize((640, 360), Image.Resampling.LANCZOS), ((index % 3) * 640, (index // 3) * 360))
    contact.save(OUT / 'tutorial-contact-sheet.png')
    scene(31).save(OUT / 'tutorial-poster.png')


def render():
    output = OUT / 'monotap-walkthrough.mp4'
    audio = soundtrack()
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    command = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(audio), '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', 'loudnorm=I=-24:TP=-3:LRA=7', '-movflags', '+faststart', '-t', str(DURATION), str(output)]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    for frame in range(DURATION * FPS):
        process.stdin.write(scene(frame / FPS).tobytes())
        if frame % (FPS * 5) == 0:
            print(f'walkthrough: {frame // FPS}/{DURATION}s', flush=True)
    process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError('Walkthrough encoding failed.')
    subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', str(output), '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], check=True)
    manifest = json.loads((CAP / 'capture-manifest.json').read_text())
    sources = list(dict.fromkeys(['ad-logo'] + [step[3] for step in STEPS]))
    metadata = {'file': output.name, 'width': W, 'height': H, 'durationSeconds': DURATION, 'fps': FPS, 'frames': DURATION * FPS, 'videoCodec': 'h264', 'pixelFormat': 'yuv420p', 'audioCodec': 'aac', 'audioRate': 48000, 'audioChannels': 2, 'voiceover': False, 'guideText': True, 'soundtrack': 'Original synthesized ambient music and chapter cues; no speech or recorded voice input', 'targetLoudnessLufs': -24, 'capturedAt': manifest['capturedAt'], 'sourceHashes': {name: hashlib.sha256((CAP / f'{name}.png').read_bytes()).hexdigest() for name in sources}, 'sha256': hashlib.sha256(output.read_bytes()).hexdigest(), 'bytes': output.stat().st_size, 'fullDecodeVerified': True}
    (OUT / 'tutorial-metadata.json').write_text(json.dumps(metadata, indent=2))
    path = OUT / 'video-metadata.json'
    previous = json.loads(path.read_text()) if path.exists() else []
    path.write_text(json.dumps([item for item in previous if item.get('file') != output.name] + [metadata], indent=2))
    print(json.dumps(metadata), flush=True)


def publish_web_assets():
    destination = ROOT / 'public/videos'
    if (OUT / 'monotap-walkthrough.mp4').stat().st_size >= 25 * 1024 * 1024:
        raise ValueError('Walkthrough exceeds the Cloudflare Pages file size limit.')
    destination.mkdir(parents=True, exist_ok=True)
    for name in ['monotap-walkthrough.mp4', 'monotap-walkthrough.vtt']:
        shutil.copy2(OUT / name, destination / name)
    with Image.open(OUT / 'tutorial-poster.png') as image:
        image.convert('RGB').save(destination / 'walkthrough-poster.jpg', quality=90, optimize=True)
    print('Published only walkthrough, poster, and captions to public/videos.', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview-only', action='store_true')
    parser.add_argument('--only', choices=['tutorial'])
    parser.add_argument('--publish', action='store_true', help='Copy the walkthrough, poster, and captions into website public assets.')
    args = parser.parse_args()
    captions()
    previews()
    if not args.preview_only:
        render()
        if args.publish:
            publish_web_assets()
