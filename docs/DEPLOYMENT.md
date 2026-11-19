# Monotap v2 deployment

Monotap uses React and Vite for its interface, Cloudflare Pages for HTTPS hosting, and Pages Functions backed by D1 for school accounts and the shared call allowance. Saved contacts remain on the device.

The primary website is https://monotapv2.pages.dev. Its address does not contain the old Workers account subdomain. The private source repository is https://github.com/ColasWasHere/monotapv2.

## Authentication

Users create an account with a unique account name, password of 8–128 characters, student grade/year and section, and an @ortigas-cainta.sti.edu.ph email or Gmail. The short school local part, such as valencia.447728, is accepted for signup and login with the school domain appended automatically.

When all Gmail sender credentials are configured, signup and ordinary password login return a six-digit email challenge instead of a session. Verification creates the session only after a correct, unexpired code; codes expire after ten minutes, allow at most five attempts, and are replaced on resend after a one-minute cooldown. Email-only login is also supported. Codes are hashed, client-bound, rate-limited, and single-use. Provisioned demonstration accounts use passwords directly. When Gmail credentials are missing, the previous password flow remains available and the capabilities endpoint disables email-code controls. Partial credentials never enable email verification. No SMS provider is used.

D1 stores salted PBKDF2 password hashes, hashed sessions and email challenges, hashed rate-limit keys, student details, tiers, and call reports. Web sessions use a Secure, HttpOnly, SameSite=Lax cookie. Native sessions use a bearer token stored through the platform key store. Free, Pro, and Ultra have 2, 10, and 30 call-button accesses in a rolling 24-hour window across all sessions and devices; the requested showcase account is unlimited. Each consumed ordinary access refreshes after 24 hours. Opening the dialer consumes an access even if the user cancels the call.

The production Pages project uses these bindings:

- AUTH_DB: monotap-auth (deb4ee10-34ed-4f78-b82f-d5878c0b1239).
- ALLOWED_EMAIL_DOMAIN: ortigas-cainta.sti.edu.ph.
- APP_ORIGIN: https://monotapv2.pages.dev.
- AUTH_SECRET: a secret of at least 32 characters, configured separately from source.
- GMAIL_SENDER: daviecrobar@gmail.com, required with the Gmail credentials to enable codes.
- GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN: private OAuth credentials, uploaded as Pages secrets.

Gmail requires a Desktop OAuth client with Gmail sending access for the sender account. `npm run auth:gmail -- --help` describes the local consent and credential-download workflow. Keep the resulting JSON inside ignored `.wrangler/`. Upload Gmail secrets to the existing Pages project using `wrangler pages secret bulk` with its project name; the older `auth:provision --secrets` command targets the legacy Worker and does not configure Pages. OAuth applications left in Google's testing mode can have short-lived refresh tokens, so check sender authorization before enabling a production release. Code delivery failures return an error and do not create an account/session.

Call reports contain network IP and available Cloudflare city/region/country data, plus coordinates and accuracy when users allow foreground location access. Android declares coarse/fine location permission and iOS supplies a when-in-use purpose description. Declining location still permits calling. Static Permissions-Policy permits geolocation only for the app itself. Reports are retained for 30 days; monitoring and administrator database views omit credential and session-token hashes.

Native CORS permits Android https://localhost and iOS capacitor://localhost. Production web login must use the production pages.dev origin; temporary deployment URLs are not allowed authentication origins.

## Verify locally

Use Node 22.12+ and JDK 21 for Android.

    npm ci
    npm run types:worker
    npm run typecheck:worker
    npm test
    npm run test:auth
    npm run test:auth-scripts
    npm run build
    npm run test:e2e
    npm run deploy:check
    npm audit --omit=dev --audit-level=high

Browser tests intercept telephone navigation and use test authentication responses; worker integration tests exercise the actual D1 authentication and concurrent call-quota writes. Live release checks additionally verify real school signup/login and native sessions without calling a person.

The public HTML entry is monotapmain.html. The root is served through public/_redirects. Native builds add their required index.html alias through the Vite plugin. Static security and cache headers live in public/_headers. HTML, service workers, manifests, and APKs revalidate; hashed web assets are immutable.

## Build the Samsung update

Configure ignored android/keystore.properties using the same key that signed the installed app. Keep that key for future updates. The release script builds the native web bundle, syncs Capacitor, and builds a signed release APK:

    powershell -ExecutionPolicy Bypass -File scripts/build-android-release.ps1

Copy android/app/build/outputs/apk/release/app-release.apk to public/downloads/monotap-android.apk, then run the regular web build. The native build excludes this APK to avoid embedding a download inside the app itself. APKs and signing files are ignored by Git.

Install with adb install -r to preserve app data. Do not uninstall or clear app data when updating. See MOBILE.md for device verification and platform details.

## Publish

Authenticate Wrangler to the intended Cloudflare account and configure AUTH_SECRET on the existing monotapv2 Pages project. The local .dev.vars file is ignored and is not deployed as source. Migrations live in migrations/; apply through 0006_monitoring_subscriptions.sql. Follow [administrator migration and provisioning](ADMIN.md) for legacy-name normalization before and after migration 0005 and the requested v2.2 accounts. The fourth migration preserves usage from the previous one-call allowance.

    npx wrangler login
    npx wrangler whoami
    npm run deploy

The deploy command builds the web bundle, applies D1 migrations, and deploys hosting/pages to monotapv2 on production branch main. hosting/pages/functions/api/[[path]].ts shares the worker implementation. The legacy Workers configuration remains available through npm run deploy:legacy and uses its own API origin. Its CANONICAL_ORIGIN setting redirects non-API requests to the new Pages address with HTTP 308, preserving the path and query. run_worker_first is enabled so existing static routes also reach this redirect. API routes keep serving the same authenticated implementation.

The v2.2 release includes a website tutorial modal, while the motion advertisement remains a separate video deliverable. Build the signed Android APK after the final frontend changes, copy it into public/downloads, then build and publish the website so both surfaces contain the same interface. Production deployment and Samsung installation must be verified separately; the historical release checks below do not establish verification for v2.2.

Before migration, export D1 to an ignored backup location. During the November 12 release, an export was saved in artifacts/auth-backup-20261112.sql and all four migrations applied successfully.

## GitHub delivery and CI

The v2 remote points to ColasWasHere/monotapv2. Keep the original origin remote available for the earlier project. Publish the reviewed source with git push v2 main.

.github/workflows/web.yml builds an Android verification package, audits production dependencies, runs worker/client/browser checks, and stores the verified web build. An explicit workflow dispatch with deploy enabled publishes the verified artifact to Cloudflare Pages. Automatic GitHub publication requires production environment secrets:

- CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
- ANDROID_KEYSTORE_BASE64, ANDROID_STORE_PASSWORD, ANDROID_KEY_ALIAS, and ANDROID_KEY_PASSWORD.

Do not commit credentials or signing files. Without these secrets, local authenticated deployment still works; automatic publication is not configured by this release. Verification runs use development APKs; publication requires the persistent signing identity. Mobile builds also provide Android development and iOS simulator artifacts. Native iOS delivery needs a Mac and Apple signing.

## Verified release: 13 November 2026

Version 2.0.1 was published to production at `https://monotapv2.pages.dev`, deployment `1f5fcc5e-d895-4b57-8146-e19d76d13706`. Cloudflare Pages Functions use the existing D1 `monotap-auth` database through `AUTH_DB`. A read-only production query confirmed all four migrations, the account/session tables, and the call-use table; D1 served the query from Singapore/APAC. Contacts and preferences retain their local-device storage.

The client, worker, and authentication-script suites passed 266 tests, and the browser suite passed 26 tests. Worker typechecking, production dependency audit, web/native builds, signed Android release lint, Workers dry-run, and Pages Functions compilation passed.

Live checks passed real web and short-username native login, secure sessions, independent logout/revocation, shared two-call allowance, denied origins/domains, Android/iOS CORS, security/cache headers, manifest and download metadata, and the APK checksum. No call accesses were consumed. The public download matches version 2.0.1/code 3, SHA-256 `b200c98fbf38cd5de3dcef8d4f2f376559fbdc9a4d79ca9c821992ebe63fe78f`.

Live desktop and mobile Chromium checks passed the official and comparison phone fronts, saved day/night preference, contact previews, reversed scroll motion, reduced motion, and layout. The canonical comparison URL `/monotapmain?concept=signal` serves revalidating HTML. Expected signed-out `/api/auth/session` requests return HTTP 401; no framework overlays or runtime errors occurred.

The local delivery folder is `artifacts/monotapv2-release`, with the APK, checksum, delivery notes, and the requested test-account details. It is ignored by Git. The app source is published to the private `ColasWasHere/monotapv2` repository. GitHub's saved OAuth login needs the `workflow` scope to publish the two Actions files; those files remain in the local checkout pending that authorization, and CI has not run yet.

## Verified release: 15 November 2026

Version 2.1.0 is published at https://monotapv2.pages.dev (Pages deployment `8c6b7b6c`). The legacy Workers endpoint was updated to version `69a74685-f129-4ea0-8b8a-a8c2c08e57cc` and retains its redirect to Pages. A D1 export was saved privately at `artifacts/auth-backup-20261115-before-admin.sql`; migration 0005 then applied successfully. All three existing accounts retained their ids, passwords, and call balances. No legacy display names needed changing.

The release adds unique canonical account names and school usernames, server-authorized administrator tools, audited bonus call allowances and session revocation, the contact-circle website preview, the original monogram, and charcoal/sage/copper dark styling. Admin username `monotap.owner` and ordinary test username `monotap.qa` were created with distinct generated passwords saved only in ignored `.wrangler/admin-v21-accounts.json`. Existing accounts were not promoted or overwritten. Videos remain separate local deliverables; [subscription proposals](SUBSCRIPTIONS.md) do not activate billing.

The client suite, worker integration checks, 108 authentication-script checks, and all 34 browser checks passed. The final color/contact-circle/mobile subset also passed after the privacy contrast repair. Production dependency audit, worker typecheck, both web/native builds, signed Android release lint, Workers dry-run, and Pages Functions compilation passed. Live `node scripts/check-release.mjs .wrangler/admin-v21-accounts.json` passed secure web/native login, duplicate-account rejection, denied normal-user admin reads/writes, audited call grants shared across devices, test-session revocation, the admin route, and matching published APK/PNG checksums. It granted one unused test call access; no call was placed or consumed.

The final APK is version 2.1.0/code 4, SHA-256 `7a402f6ba48c069e8f8f153b59faf29d532e409a754681f682ca4a51458a2e01`. It installed successfully with `adb install -r` on the Samsung SM-A025F, preserving its original installation date, saved primary contact, signed-in dashboard, and two available daily calls. Read-only device inspection found no Monotap crashes or uncaught errors. Android and iOS projects contain the same final web assets; native iOS compilation remains a macOS/Xcode step.

Live in-app browser validation confirmed the redesigned contact circle, persisted dark theme, copper selection line, and absence of video elements. The existing browser service worker correctly offered **Update** and loaded the new version after it was selected. An already installed web app may show this update button before its new interface appears. Desktop and 320/390px layouts were visually checked, including the repaired privacy ledger.

Source publication uses a clean checkout of canonical `v2/main` and only this release's changes so the existing local workflow commit remains preserved. The workflows' separate GitHub authorization requirement remains unchanged.

## Verified visual hotfix: 15 November 2026

Version 2.1.1 is published at https://monotapv2.pages.dev (final Pages deployment `403f1891`). The legacy Worker is version `3a5a06da-bc4b-457a-838d-462a7543f045` and retains the canonical redirect. Final assets are `monotapmain-kudpAMdQ.js` and `monotapmain-qCJL0AJ8.css`.

The privacy contact ledger now owns its component and stylesheet, without the previous card transforms or scaling. Its names, captions, spacing, and contrasting colors render in both themes. Contact connectors have explicit SVG fill/stroke attributes, including a visible unfilled fallback when connector CSS is unavailable. Mobile and tablet previews provide enough vertical room for the centre name and caption to stay clear of the contact buttons. The `/admin` hosting alias now redirects to `/monotapmain#/admin`, preserving the administrator destination through login; the old HTML rewrite dropped it during Pages URL normalization.

All 11 targeted layout regressions and both administrator-link browser smoke tests passed against production. The geometry checks cover three contact selections at 320, 390, and 768px in both themes; ledger and connector checks also cover 1440px desktop. The existing reduced-motion case passed locally. Fresh production screenshots show readable contact lists and unobscured labels. Page identity, meaningful content, framework overlays, console health, and interactions were checked; the only console response is the expected signed-out session HTTP 401. In-app browser inspection also verified both visual repairs and the service-worker Update flow. Read-only live checks confirm the final bundles, the admin redirects, signed-out admin denial, and matching published APK/original-PNG checksums.

The signed Android APK is version 2.1.1/code 5, 3,382,586 bytes, SHA-256 `580b65eaa2dd467e53139d52b91ec8cc23737dae0f731da10287dab7a8efe649`. Web/native builds, Android/iOS asset synchronization, and Android release lint passed. The final APK installed with `adb install -r` on Samsung SM-A025F, preserving its original installation date, account, both contacts, primary selection, and two daily calls. Read-only verification found no Monotap crashes and placed no calls. Native iOS compilation remains untested on this Windows host. Both requested MP4s remain separate local deliverables and are excluded from the website and native package.

## Verified release: 19 November 2026

Version 2.2.2 is published at https://monotapv2.pages.dev (Pages deployment `74b9493e`). The legacy Worker is version `24278eac-bcdc-4f34-ba5e-dab847755599` and retains its canonical redirect. Final bundles are `monotapmain-DYZfgLhK.js` and `monotapmain-oZ6UGiZZ.css`.

The release completes the minimal red website, single typing cursor, narrow signup layout, website-only 58-second text/music tutorial, location monitoring, administrator call grants, Free/Pro/Ultra tiers, three palettes, and email verification. Gmail credentials are privately configured on Pages and the legacy Worker; Google accepted the saved sender authorization and the live capabilities endpoint enables email codes. No live test email was sent. The provisioning helper avoids colliding with an existing sender variable.

Confirmed repairs cover delayed sign-in capability responses hiding passwords, duplicate call consumption after a lost response, paid palettes retained by Free accounts, lost contacts/settings destinations during login/setup, reset using an old destination, Unicode verified-name uniqueness, normalized enrollment overflow, unsupported database sections, and inaccurate refresh countdowns after tier downgrades. A dedicated Pages Function serves tutorial byte ranges: real Chromium seeking to 10 and 20 seconds now works rather than returning to zero.

Validation passed 39 client tests, 163 backend/feature-provision tests, 141 script tests (including 29 HTTP range cases), all 78 browser checks, and the final 27 production-build regressions. Worker typechecking, web/native builds, signed Android assembly with release-vital lint, Workers dry-run, Pages Functions compilation, and the production dependency audit passed. Live checks verified all three requested account roles, the unlimited showcase allowance, staff access rules, sanitized database views, admin redirects, matching video/poster/guide/APK hashes, tutorial playback/seeking, and meaningful pages without framework overlays or runtime errors. Desktop 1440px and phone 320/390px screenshots were inspected; the browser suite also covers 768px. Expected signed-out session requests return HTTP 401. Browser plugin was unavailable, so validation used the repository's Playwright workflow.

The signed APK is version 2.2.2/code 8, 3,371,845 bytes, SHA-256 `33e5861b04a93dbcfb450202e02456438fe8ad1b488c0172b1859b2a9873d450`. The matching update installed successfully on Samsung SM-A025F with `adb install -r`, retaining the original 7 November installation timestamp. The phone was locked, so saved-contact/account UI was not rechecked in this release. Android/iOS assets were synchronized; native iOS compilation remains untested on Windows. No calls were placed or consumed. The motion advertisement remains a separate local deliverable; neither video is packaged in native apps.

Source release `6b03da7` was pushed successfully to canonical `ColasWasHere/monotapv2` main. The two verification workflows remain in the primary checkout: the saved CLI login lacks workflow scope, and the GitHub connector returned 404 for this private repository when attempting their upload. CI has not run for this release; local and live checks above are the validation evidence.
