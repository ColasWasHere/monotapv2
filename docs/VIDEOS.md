# Monotap product videos

The website includes a text-guided walkthrough behind **Watch walkthrough**. It uses clear instructions, original music, and subtle chapter cues, with no voiceover. The motion advertisement is a separate local deliverable. Native Android and iOS packages exclude the tutorial assets.

| File | Format | Content |
| --- | --- | --- |
| [Walkthrough](../public/videos/monotap-walkthrough.mp4) | 58 seconds, 1920 × 1080, 30 fps | A classic text guide for student details, email verification, saving a contact, location sharing, the phone dialer, monitoring, Free/Pro/Ultra access, themes, and installation. Original ambient music and short chapter cues; no speech. An optional English guide-text track accompanies the visible instructions. |
| [Motion advertisement](../artifacts/media/monotap-ad-v4.mp4) | 28 seconds, 1080 × 1920, 30 fps | Minimal red/monochrome film with typing, the refreshed contact preview, call-button match cuts, a sample location map, monitoring, three color palettes, and the live red mark. Original 120 BPM music follows the edit, with a quiet hold at 24–26 seconds. No voiceover. |
| [Previous red advertisement](../artifacts/media/monotap-ad-v3.mp4) | 24 seconds, 1080 × 1920, 30 fps | Preserved earlier red/monochrome edit. |
| [Previous advertisement](../artifacts/media/monotap-ad-v2.mp4) | 27 seconds, 1080 × 1920, 30 fps | Preserved earlier green/sage/copper edit for comparison. |
| [Original icon](../public/downloads/monotap-original-logo.png) | 1024 × 1024 PNG | Archived source icon. Capture and rendering scripts leave this file unchanged. |

Both videos use H.264 video, AAC stereo audio, yuv420p pixels, and MP4 fast-start metadata. The renderer verifies full audio/video decoding before publication. Captures use fictional accounts, contacts, and a sample location without creating production accounts or placing calls. The guide explains that precise location is optional and declining it still permits calling. Plans describe current access allowances; paid checkout is not enabled.

The tutorial uses clear chapter labels and readable app captures. Both videos use only locally synthesized instrumental music and sound cues. Neither uses voiceover, speech, generated imagery, a phone mockup, blur, or third-party music. Manrope is bundled under the SIL Open Font License. The archived original icon remains unchanged.

## Reproduce

Start Vite on port 5173, then run:

```powershell
$env:MONOTAP_CAPTURE_URL = 'http://127.0.0.1:5173/monotapmain.html'
$env:MONOTAP_CAPTURE_SCALE = '3'
node scripts/capture-video-assets.mjs
python scripts/render-videos.py --only tutorial --publish
python scripts/render-motion-ad.py
```

The Python renderers require `Pillow`, `numpy`, `fonttools`, `brotli`, and `imageio-ffmpeg`. This workspace has those packages in `artifacts/media/python-deps`; set `PYTHONPATH` to that absolute directory when using the bundled Python runtime. Both renderers support `--preview-only` to inspect their poster and contact sheet before encoding. The capture manifest records each crop, viewport, palette, theme, scale, and the original icon's SHA-256 hash. Desktop and mobile landing captures cover day and night.

Finished renders, scene PNGs, contact sheets, instrumental soundtracks, and metadata are written to the ignored `artifacts/media/` folder. The walkthrough renderer never reads voice recordings or calls a speech synthesizer. `--publish` copies only the walkthrough MP4, [English guide text](../public/videos/monotap-walkthrough.vtt), and poster to `public/videos/`, after checking the Pages file-size limit. The website loads the video after the walkthrough dialog opens. Service-worker precaching excludes `videos/`, and native builds remove the directory. The advertisement stays in `artifacts/media/`.

The 19 November 2026 release publishes the 58-second text/music guide. Live Chromium confirmed 1920 × 1080 playback, seeking to 10 and 20 seconds, and dialog close/focus restoration. A narrowly scoped Pages Function provides HTTP byte ranges for the tutorial because the static host returned whole-file responses and seeking reset to zero. It preserves cache/security headers; its 29 regression tests cover ranges, conditional requests, HEAD, and invalid requests. The live MP4 matches SHA-256 `4a2ce330fc3434beac4d6f2d32c4658eb63863314092c16cc2dd67928977dcf0` and remains excluded from native packages.
