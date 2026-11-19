# Monotap

A student emergency-contact app with a minimal introduction, a responsive dashboard, and one-tap access to a trusted person's number. Sign in with an STI Ortigas–Cainta school account or Gmail. Contact names, numbers, and preferences stay on the device; accounts, call allowances, and call-location reports are stored in Cloudflare D1.

The starting contact is **09670260645**, the personal safety number supplied for this project. Choose your own primary contact in the app. Tapping Call opens the device's telephone handler; the operating system may ask you to confirm the call.

**Open the app:** <https://monotapv2.pages.dev>

**Videos:** The website has a tutorial button for the walkthrough. The motion advertisement remains a separate MP4; see [video source and rendering](docs/VIDEOS.md).

**Original logo:** [Download PNG](https://monotapv2.pages.dev/downloads/monotap-original-logo.png).

**Android APK:** [Download the published Monotap APK](https://monotapv2.pages.dev/downloads/monotap-android.apk)

**Admin and monitoring page:** [Open staff tools](https://monotapv2.pages.dev/admin) (administrator or monitoring account required).

## Features

- Introductory website and first-use app walkthrough.
- A minimal contact introduction with a call-button preview and scroll-linked text animations.
- Automatic day/night styling with a saved manual override, reduced-motion support, and red/black, STI blue/yellow, and monochrome palettes. Pro and Ultra unlock the extra palettes.
- Selectable contact previews and a direct path to adding your trusted person.
- Student signup with account name, grade/year, section, and an `@ortigas-cainta.sti.edu.ph` email or Gmail. Login accepts a short school username, such as `valencia.447728`.
- Email verification for signup and password login when the Gmail sender is configured, plus optional email-code login. Codes expire after ten minutes and can only be used once. Without sender credentials, the existing password flow remains available; provisioned demonstration accounts use passwords directly.
- Unique account names and school usernames enforced in D1, including simultaneous signup attempts and normalized spelling/case.
- Free, Pro, and Ultra allow 2, 10, and 30 call accesses per rolling 24 hours, enforced across devices. Each access refreshes 24 hours after use. The showcase account has unlimited uses. Administrators can grant additional uses by account email and set account tiers; payment checkout is not enabled.
- A protected staff dashboard with account search, location reports, sanitized database sections, and an activity log. Monitoring accounts have read access; administrators can grant calls, change tiers, and revoke user sessions. Server-side roles authorize every request.
- Each successful dialer-opening request records the account, time, network IP, and available network area. Coordinates and accuracy are included when the user permits location access. Declining location still permits calling.
- Dashboard with a primary call action and custom emergency contacts.
- Selected-contact import where the browser or native device supports it, with manual entry available everywhere.
- Local contact settings and an installable web app. Cached screens work offline; login and call allowance checks require internet access.
- Android and iOS projects using the same responsive interface.
- Cloudflare Pages hosting, an authenticated API, and GitHub Actions verification/build workflows.

## GUI and Figma

[Open the Monotap Figma file](https://www.figma.com/design/iaqcvsAGCEpLadQ1vPpMIN?node-id=13-2). The file contains the saved concept and foundations. Figma accepted an import of all eight original reference artboards on 13 November; post-import layer and appearance verification remains blocked by the Starter MCP quota. These reference compositions predate the current account and call-allowance interface. The [design handoff](docs/DESIGN.md) records the returned nodes, local SVG/PNG designs, and validation limits.

## Run locally

Use Node.js 22.12 or newer and npm:

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Production builds use `npm run build`; `npm run preview` serves the resulting `dist` folder locally.

## Verify

```sh
npm test
npm run test:auth
npm run test:auth-scripts
npm run typecheck:worker
npm run build
npx playwright install chromium
npm run test:e2e
npx wrangler deploy --dry-run
npm audit --omit=dev
```

Browser checks exercise the app without calling a real person. See [recorded mobile checks](docs/MOBILE.md#verified-environments) for physical-device installation and telephone-handler coverage.

## Install on a phone

Android can install the generated APK. iPhone and iPad can install the web app from Safari's **Share → Add to Home Screen** menu. Native iOS builds require a Mac, Xcode, and Apple signing. Desktop browsers can use the website; calling depends on an installed telephone handler.

See [mobile build and device testing](docs/MOBILE.md) for platform requirements, packaging, and installation commands. The website's download status is generated from the packaged APK's presence at build time, so a clean source checkout does not offer a missing download. APKs are build artifacts and are excluded from Git.

Native packaging uses `npm run build:mobile` so an existing APK download is never embedded inside another APK or iOS app. After copying a freshly built Android APK to `public/downloads/monotap-android.apk`, run the regular `npm run build` to include its download in the website.

## Hosting and GitHub

The source repository is [ColasWasHere/monotapv2](https://github.com/ColasWasHere/monotapv2) (private). The primary website address is <https://monotapv2.pages.dev>. See [deployment details](docs/DEPLOYMENT.md) for publishing commands, authentication configuration, and release checks. GitHub deployment needs a scoped Cloudflare API token and Android signing secrets in its production environment.

## Privacy and dependency review

There is no server-side contact database, analytics, or contact upload. D1 stores account email, unique username and normalized account name, grade/year and section, server-controlled roles and tiers, salted password hashes, hashed sessions and verification codes, rate limits, call access timestamps, additional-call balances, and staff audit records. Call reports contain network IP and available approximate area, plus coordinates and accuracy only with location permission. Reports are retained for up to 30 days and read by monitoring and administrator accounts. Operational database views exclude credential hashes and session tokens.

Mailbox ownership is checked when email verification is enabled. The native contact pickers share only the selected contact; a broad address-book permission is not required. Location is requested while opening the dialer, with no background location permission. Browser storage is local and can be removed by clearing site data; it is not encrypted backup storage.

Telephone numbers and saved contact settings are validated before use. Cloudflare static responses use a restrictive content security policy, prevent framing, and disable unused device permissions. These controls complement application validation and device testing; they do not provide phone service or emergency dispatch.

The production dependency audit currently has no reported advisories. The build dependency tree retains one upstream low-severity `deepmerge` prototype-poisoning advisory ([GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)), surfaced through four package entries. Its merge occurs in the Rollup resolver's constant build defaults rather than the served app. No patched compatible release is published; npm's suggested fix downgrades the PWA plugin outside this project's supported configuration. The Workbox `glob` override removes the moderate traversal/matching advisories while preserving compatible build APIs. Recheck audits when updating dependencies.

Manrope is bundled locally under its [SIL Open Font License](public/fonts/OFL-Manrope.txt).
