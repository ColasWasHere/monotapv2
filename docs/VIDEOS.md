# Monotap product videos

Two finished MP4s accompany the 15 November update. They are delivered as local files and are not embedded in or published through the website.

| File | Format | Content |
| --- | --- | --- |
| [Walkthrough](../artifacts/media/monotap-walkthrough.mp4) | 46 seconds, 1280 × 720, 24 fps | Approved six-step tutorial: account creation, trusted contact, calling, contacts, call allowance, and installation. Includes locally synthesized narration, English captions, and an original ambient soundtrack. |
| [Revised motion advertisement](../artifacts/media/monotap-ad-v2.mp4) | 27 seconds, 1080 × 1920, 30 fps | Edited typographic film with real app close-ups, kinetic letter reveals, match cuts, beat-synced macro cuts, and a quiet rest before the original-logo end card. Charcoal, forest, pale sage, and muted copper art direction. Includes an original electronic soundtrack composed to the edit. |
| [Original icon](../public/downloads/monotap-original-logo.png) | 1024 × 1024 PNG | Exact copy of the existing iOS app icon. The logo has not been redrawn or replaced. |

Both videos use H.264 video with AAC stereo audio, the widely supported yuv420p pixel format, and MP4 fast-start metadata. Full video/audio decoding was checked with FFmpeg after rendering. No account is created and no call is placed while producing the captures. The displayed account and contact details are fictional demonstration data. Contacts remain stored on each device; the videos make no contact-sync or subscription-service claims.

The tutorial is deliberately legible; the revised advertisement has faster cuts and movement followed by a quiet rest. Neither video uses AI video generation or a third-party stock music track. Narration is Microsoft Zira from the local Windows speech synthesizer. Music is synthesized from the source scripts. The revised ad uses the app's locally bundled, SIL-licensed Manrope variable font. Its original logo has not been reinterpreted. The earlier advertisement remains preserved as `artifacts/media/monotap-motion-ad.mp4` for comparison.

## Reproduce

Start Vite on port 4175, then run:

```powershell
node scripts/capture-video-assets.mjs
powershell -ExecutionPolicy Bypass -File scripts/video-narration.ps1
python scripts/render-videos.py
python scripts/render-motion-ad.py
```

The Python renderers require `Pillow`, `numpy`, `fonttools`, `brotli`, and `imageio-ffmpeg`. `MONOTAP_CAPTURE_URL` can override the local capture URL. Use `MONOTAP_CAPTURE_SCALE=3` for the revised ad's high-resolution UI assets. `render-motion-ad.py --preview-only` renders its poster and contact sheet without encoding the video. Captures use Playwright interception because the in-app browser cannot inject the test authentication responses required for these signed-in demonstration screens. Playwright does not contact the production database.

Finished renders, scene PNGs, contact sheets, soundtrack WAVs, narration WAVs, and metadata are written into the ignored `artifacts/media/` folder. [English tutorial captions](../artifacts/media/monotap-walkthrough.vtt) accompany the narration. These media artifacts are intentionally excluded from the website, APK, and Git source delivery. The original PNG icon remains available separately. The renderers do not publish video files or embed videos into the product.
