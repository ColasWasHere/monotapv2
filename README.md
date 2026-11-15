# Monotap

A student emergency-contact app with an interactive introduction, a responsive dashboard, and one-tap access to a trusted person's number. A school account is required. Contact names, numbers, and preferences stay on the device; account credentials and call allowances are stored in Cloudflare D1.

The starting contact is **09670260645**, the personal safety number supplied for this project. Choose your own primary contact in the app. Tapping Call opens the device's telephone handler; the operating system may ask you to confirm the call.

**Open the app:** <https://monotapv2.pages.dev>

**Videos:** Separate local MP4 deliverables; see [video source and rendering](docs/VIDEOS.md).

**Original logo:** [Download PNG](https://monotapv2.pages.dev/downloads/monotap-original-logo.png).

**Android APK:** [Download Monotap v2.1.0](https://monotapv2.pages.dev/downloads/monotap-android.apk)

**Admin page:** [Open admin tools](https://monotapv2.pages.dev/admin) (administrator account required).

**Phone-front comparison:** [Open the previous preview](https://monotapv2.pages.dev/monotapmain?concept=signal)

## Features

- Introductory website and first-use app walkthrough.
- An interactive trusted-circle introduction with a call-button preview. The previous 3D phone preview remains available at the comparison URL.
- An animated day/night toggle across the website, account, and app screens, with saved preference and reduced-motion support.
- Selectable contact previews and a direct path to adding your trusted person.
- Simple password signup and login using an `@ortigas-cainta.sti.edu.ph` email. Login accepts the short username, such as `valencia.447728`. No SMS or email code is required.
- Unique account names and school usernames enforced in D1, including simultaneous signup attempts and normalized spelling/case.
- Two call accesses per rolling 24 hours, enforced for the account across devices. Each access refreshes 24 hours after use. Administrators can grant additional uses shared across the account’s devices.
- A protected admin dashboard with account search, call grants, session revocation, and an activity log. Server-side roles authorize every admin request; normal accounts cannot access admin data.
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

There is no server-side contact database, analytics, or contact upload. D1 stores school email, unique username and normalized account name, server-controlled roles and test-account status, salted password hashes, hashed sessions, rate limits, call access timestamps, additional-call balances, and admin audit records. Signup restricts the email domain without checking mailbox ownership. The native contact pickers share only the selected contact; a broad address-book permission is not required. Browser storage is local and can be removed by clearing site data; it is not encrypted backup storage.

Telephone numbers and saved contact settings are validated before use. Cloudflare static responses use a restrictive content security policy, prevent framing, and disable unused device permissions. These controls complement application validation and device testing; they do not provide phone service or emergency dispatch.

The production dependency audit currently has no reported advisories. The build dependency tree retains one upstream low-severity `deepmerge` prototype-poisoning advisory ([GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)), surfaced through four package entries. Its merge occurs in the Rollup resolver's constant build defaults rather than the served app. No patched compatible release is published; npm's suggested fix downgrades the PWA plugin outside this project's supported configuration. The Workbox `glob` override removes the moderate traversal/matching advisories while preserving compatible build APIs. Recheck audits when updating dependencies.

Manrope is bundled locally under its [SIL Open Font License](public/fonts/OFL-Manrope.txt).
