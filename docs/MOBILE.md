# Monotap on your phone

Monotap has an Android app, an iOS source project, and an installable web app. Sign in with an STI Ortigas–Cainta school account or Gmail. Contacts and settings stay on the device; the server stores account sessions, tier-based call allowances, and call-location reports. The system contact picker shares only the contact you choose; Monotap does not request your entire address book.

## Android

Download the Android APK from the website and open it on your phone. Permit installation from your browser if Android asks. Android 7.0 (API 24) or newer is required. Updates use the configured persistent signing key to preserve the installed app's data. Keep that key private and reuse it for subsequent releases.

Development signing keys can differ between local builds and CI runs. Updates must retain the installed app's signing identity. If Android rejects an update because its signing key changed, recover the original key and rebuild; uninstalling the previous app clears its saved contacts and settings. Release builds require the ignored `android/keystore.properties`, including `storeFile`, `storePassword`, `keyAlias`, and `keyPassword`.

To build from source, install Node.js 22+, JDK 21, and Android Studio with Android SDK 36. Set `JAVA_HOME` to JDK 21 and `ANDROID_HOME` to your Android SDK folder, then run:

```sh
npm ci
npm run build:mobile
npx cap sync android
cd android
./gradlew assembleDebug
```

On Windows use `gradlew.bat assembleDebug`. The debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`; use the signed release below when updating an existing release installation.

For a signed Windows release build with the configured persistent key and JDK 21, run:

```powershell
./scripts/build-android-release.ps1
```

The signed APK is `android/app/build/outputs/apk/release/app-release.apk`. The Android app connects to `https://monotapv2.pages.dev/api/auth` for signup, login, session checks, and call access. When the Gmail sender is configured, signup and ordinary password login require an emailed six-digit code; email-code login is also available. Codes expire after ten minutes. Without sender credentials, the password flow remains available, and provisioned demonstration accounts sign in directly with their passwords. Students can enter a short username such as `valencia.447728`; the app appends `@ortigas-cainta.sti.edu.ph`.

The native build excludes the downloadable APK and the website tutorial video from its bundled web assets. To publish a new APK on the website, copy the finished APK to `public/downloads/monotap-android.apk`, then run `npm run build` for the website. Download availability is generated from that file; a checkout without the APK does not advertise a download.

To install on a connected Android phone, enable Developer options and USB debugging, connect with a data cable, and accept the device's trust prompt:

```sh
adb devices
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -n app.monotap.student/.MainActivity
```

## iPhone and iPad

Open the deployed Monotap website in Safari, tap Share, and choose **Add to Home Screen**. This installs the web app without an App Store download. Sign in with a school account to use it. Calling opens the system telephone prompt; contact import depends on browser support, and you can always enter a number manually.

For the native iOS app, use Node.js 22+ and a Mac with Xcode 26.0 or newer. The app requires iOS/iPadOS 15 or newer. Installing on a physical device also requires an Apple signing identity:

```sh
npm ci
npm run build:mobile
npx cap sync ios
npx cap open ios
```

In Xcode, choose the `App` target, set your development team, select your connected iPhone, and run. Distribution to other iPhones requires Apple provisioning, TestFlight, or an App Store release. An Android APK cannot be installed on iOS.

The build workflow is configured to compile for the iOS Simulator on the `macos-26` runner using Xcode 26.6 and archive its `.app` bundle. This workflow has not been run yet, so native iOS compilation remains unverified. A simulator `.app` is not an IPA and cannot be installed on a physical iPhone. A device build must be compiled and signed for that device or distributed through Apple's supported release channels.

## Calling and contact privacy

The default contact is **09670260645**. This is a personal safety contact, not an official emergency dispatch service. Replace it with a trusted person or the correct emergency number for your location.

The emergency button checks the account's call allowance and requests foreground location, then hands the selected number to the device's dialer. Monotap does not automatically place calls, send messages to contacts, or upload contacts. Calling needs a working internet connection for account access and working phone service; installing the app does not create emergency connectivity. Free, Pro, and Ultra allow 2, 10, and 30 uses per rolling 24 hours; the showcase account is unlimited. Each ordinary dialer opening uses one access even if the user does not place a call. For urgent calling when Monotap access is unavailable, use the device's phone app directly.

When opening the dialer, the monitoring team and administrators receive the caller's account, time, network IP, and any approximate area supplied by the network. Coordinates and accuracy are included only when the user permits location. Android requests coarse/fine foreground location and supports the system's approximate-location choice; iOS displays a when-in-use purpose description. Declining permission or failing to obtain location does not block calling. Neither platform requests background location. Location reports are removed by request-triggered cleanup after 30 days.

Android uses its selected-phone contact picker and iOS uses `CNContactPickerViewController`. Neither native app declares a broad contacts permission. Only the chosen name and number are returned to the local app.

Monotap does not sync settings to its own cloud service. Android app backup is disabled. The iOS project does not exclude app data from operating-system backups, so settings may be included in the device's normal backup according to its configuration. Web settings follow the browser's storage and backup behavior.

## Verified environments

On 7 November 2026, the Android APK was installed and launched on the connected Samsung Galaxy A02 (SM-A025F), running Android 12/API 31 with WebView 156.0.8078.47. The introductory screen, completion button, dashboard, and contact navigation worked. The native contact picker imported the selected contact with the authorized number **09670260645**; canceling a later picker attempt preserved the editor fields. The saved contact and one-tap selection survived force-stop and relaunch. The dashboard call button opened Samsung's dialer with **09670260645**. No call was placed, and telephone service was not tested.

The APK verified on 7 November was package `app.monotap.student`, version 1.0 (code 1), 4,287,666 bytes, minimum API 24 and target API 36. SHA-256: `dedf520387e87318b25df9292d6344d91ba89a97dfdd1c410c3a671312d0bb50`. Its development signature was verified. It has since been replaced in the website's downloads by version 2.

On 12 November 2026, the signed release build succeeded with JDK 21 and SDK 36, including Gradle's release lint checks. `public/downloads/monotap-android.apk` is version 2.0.0 (code 2), 3,346,091 bytes, minimum API 24 and target API 36. SHA-256: `22d0967d8be66d1148713b0fbc3146cc6a604e3ddb625d379b1bf3171a4aa65b`. The same APK and a checksum file are available in the ignored `artifacts/monotapv2-release` delivery folder.

The signature matches the existing Samsung installation: certificate SHA-256 `c71610dcbf0554c71ed8744a36ae67bc7190456c0ca92234bad5b8eec926a738`. `adb install -r` succeeded on Samsung Galaxy A02 (SM-A025F), and the installed package reports version 2.0.0/code 2 with its original installation date preserved. The release is not debuggable. The manifest declares neither `READ_CONTACTS` nor `CALL_PHONE`; cleartext traffic and Android app backup are disabled. The bundled web assets exclude the downloadable APK and use the new Pages API address. The app's reconnect state rendered correctly while the Pages API was awaiting deployment; account and contact-preservation checks follow deployment.

Native iOS compilation and device installation require macOS/Xcode. This Windows workspace can generate the iOS project but cannot sign or build an IPA. No iPhone or Mac is connected, so native iOS installation has not been tested here. The published website has browser validation recorded in the deployment documentation; a live Samsung Chrome check has not yet been completed.

On 13 November 2026, version 2.0.1/code 3 passed the signed Android release build and lint with JDK 21/SDK 36. The APK is 3,350,715 bytes, SHA-256 `b200c98fbf38cd5de3dcef8d4f2f376559fbdc9a4d79ca9c821992ebe63fe78f`, and retains the same signing certificate. The website download was checked against this exact checksum. Native Android and iOS web assets were synchronized with the final interface and exclude the downloadable APK.

`adb install -r` updated the connected Samsung Galaxy A02 to 2.0.1/code 3 while preserving its 7 November installation date. The existing Trusted contact and Haha contact, including Haha's one-tap selection, matched the latest pre-update contact screen. Day/night mode, logout, fresh password login, and contacts after login were verified. A network timeout on the first login attempt cleared after retry; credentials were accepted and both call accesses remained available. No call was placed or allowance consumed. Automatic approval review blocked the optional action to open the deployed website in Samsung Chrome, so that browser-specific check remains unverified.

On 15 November 2026, the signed version 2.1.0/code 4 built successfully with release lint. APK SHA-256 is `7a402f6ba48c069e8f8f153b59faf29d532e409a754681f682ca4a51458a2e01`; its published download matches. `adb install -r` succeeded on the same Samsung SM-A025F, keeping the original installation date and saved signed-in dashboard/contact. The primary contact and two daily call uses were visible after update. MainActivity resumed normally; Monotap crash and app logs had no uncaught runtime failures. Verification was read-only and placed no calls. Android and iOS projects were synchronized with the final web assets, including the administrator tools and shared dark theme. Native iOS compilation and installation remain untested on this Windows host.

The 15 November visual hotfix is version 2.1.1/code 5. Its signed APK is 3,382,586 bytes, SHA-256 `580b65eaa2dd467e53139d52b91ec8cc23737dae0f731da10287dab7a8efe649`, and retains certificate `c71610dcbf0554c71ed8744a36ae67bc7190456c0ca92234bad5b8eec926a738`. The native build, Android/iOS asset sync, and signed release build with release-vital lint and full release lint passed. `adb install -r` updated the Samsung SM-A025F to 2.1.1/code 5 while retaining its 7 November installation date. Read-only UI checks confirmed the signed-in dashboard, both existing contacts, primary selection, number, two available daily calls, and Settings version. MainActivity resumed without Monotap crash-buffer entries. No calls were opened or placed, and the account was not signed out. Local delivery files are in ignored `artifacts/monotapv211-release/`.

On 18 November 2026, version 2.2.0/code 6 passed the native web build, Android/iOS asset synchronization, signed Android assembly with release-vital lint, and full release lint. The feature-release APK is 3,371,945 bytes, SHA-256 `c811c1646ce34c61e5b4a87f5b1d705f211283be1bac73739f9023b094c205e7`, with the existing Samsung signing certificate. Its JavaScript bundle matches the iOS and native build copies byte for byte; the package excludes tutorial MP4s and a nested APK download. Android declares only foreground coarse/fine location alongside its existing internet access. iOS includes a when-in-use location description; native iOS compilation remains untested on Windows.

`adb install -r` succeeded on the connected Samsung SM-A025F. Package inspection retained the original 7 November installation time and app-data inode. The signed-in dashboard retained the existing Haha primary contact and number, dark theme, and both available Free call uses. Location permission remains ungranted; its request dialog was not exercised because opening the dialer consumes an allowance. The app launched without Monotap crash-buffer entries. No calls were opened or placed, no permissions were granted, and account/contact data was not reset. A subsequent appearance update is separate from this feature-release package.

On 19 November 2026, version 2.2.2/code 8 passed signed Android assembly and release-vital lint and was installed with `adb install -r` on Samsung SM-A025F. The APK is 3,371,845 bytes, SHA-256 `33e5861b04a93dbcfb450202e02456438fe8ad1b488c0172b1859b2a9873d450`; the original 7 November installation timestamp remained unchanged. Android and iOS contain the same final `monotapmain-DYZfgLhK.js` bundle and exclude tutorial media and nested APKs. The phone was locked during the final check, so existing contact/account UI was not rechecked. No calls or location permissions were exercised; native iOS compilation remains untested on Windows.
