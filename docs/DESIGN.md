# Monotap design handoff

Monotap uses a calm ivory, ink, and leaf-green interface. The main action is a large, plainly labelled **Call contact** button. The landing page introduces the app; onboarding makes the supplied personal contact visible and easy to replace before entering the dashboard.

## Figma and editable files

[Open the saved Figma concept and foundations](https://www.figma.com/design/iaqcvsAGCEpLadQ1vPpMIN).

The saved file contains the concept image, color variables, spacing/radius variables, and six text styles. On 13 November 2026, Figma accepted an import of all eight local reference artboards and returned their node identifiers; [open the imported desktop landing artboard](https://www.figma.com/design/iaqcvsAGCEpLadQ1vPpMIN?node-id=13-2). The Starter MCP quota then blocked inspection of the imported layers, fonts, and screenshots, so their persistent structure and visual appearance remain unverified. Exact identifiers and remaining checks are recorded in [figma-state.json](figma-state.json).

Eight screen designs are included in this repository as SVG artboards, PNG previews, shared scene data, and a local Figma import plugin. [Open the design gallery](design/index.html) or open the individual SVG/PNG files. SVGs retain text elements and named groups; PNGs are visual references.

The accepted import used a self-contained HTML conversion of the scene data, with embedded Manrope and separate text, surface, and SVG icon elements. A local Chromium comparison matched the dashboard PNG before submission. Figma's HTML import produces plain layers rather than components or variable bindings; the returned import success is not a substitute for checking the resulting Figma layers. These artboards preserve the original 7 November reference compositions, including earlier account-free wording. The current v2 app requires a school account and includes the newer phone concepts, scroll motion, and day/night theme; the reference artboards are not a current-release screen capture.

The local development plugin remains available as an alternative import method:

1. Open the Figma desktop app and the Monotap design file.
2. Choose **Plugins → Development → Import plugin from manifest**.
3. Select [design/figma-import/manifest.json](design/figma-import/manifest.json).
4. Run **Monotap · Editable GUI import**. It creates a new page with all eight artboards.

The plugin has not been executed or visually verified inside Figma. It requires the Manrope font styles Regular, Medium, SemiBold, Bold, and ExtraBold. It creates native text, frames, shapes, and icon vectors with literal colors. It does not create component sets, auto-layout, interactions, or variable bindings. Text positioning uses a baseline approximation, so compare an imported screen with its PNG before further editing. Running it again creates another page. The plugin requests no network access.

## Screen coverage

| Artboard | Dimensions | Purpose |
| --- | --- | --- |
| [Landing desktop](design/landing-desktop.svg) | 1440 × 2680 | Introduction, app preview, setup steps, privacy, installation |
| [Dashboard desktop](design/dashboard-desktop.svg) | 1440 × 1050 | Sidebar navigation, one-tap contact, contact circle |
| [Dashboard mobile](design/dashboard-mobile.svg) | 390 × 1010 | Large call action and mobile navigation |
| [Onboarding mobile](design/onboarding-mobile.svg) | 390 × 957 | Explain and customize the default personal contact |
| [Contacts mobile](design/contacts-mobile.svg) | 390 × 844 | Add, edit, choose, call, and remove contacts |
| [Contact editor mobile](design/contact-editor-mobile.svg) | 390 × 844 | Selected phone-contact import or manual number entry |
| [Settings mobile](design/settings-mobile.svg) | 390 × 1270 | Privacy, install options, calling behavior, reset |
| [Landing mobile](design/landing-mobile.svg) | 390 × 2640 | Responsive introductory website |

The artboards show reference compositions. The implemented app adapts to viewport size and content length rather than reproducing fixed artboard heights.

## Foundations

| Token | Value | Use |
| --- | --- | --- |
| Ivory | `#F5F5F0` | Page surface, inverse call-panel text |
| Ink | `#202722` | Primary text and landing-page actions |
| Leaf | `#427B54` | Call panel, icons, selected actions |
| Lime | `#EAF0DD` | Selected navigation, badges, soft backgrounds |
| Muted | `#687268` | Supporting text |
| White | `#FFFFFF` | Cards and fields |
| Border | `#DEE3D8` | Card boundaries and dividers |
| Danger | `#A93D32` | Reset/remove actions |

Typography uses Manrope. Saved Figma styles are Display 76/82 ExtraBold, Heading 40/48 ExtraBold, Title 26/34 ExtraBold, Body 16/26 Regular, Button 14/20 Bold, and Eyebrow 11/16 Bold. Screen-specific sizes adapt the hierarchy for mobile. Spacing follows a 4-pixel rhythm, with 16- and 24-pixel foundations; cards use 22–32-pixel corner radii and primary buttons use pill shapes.

The identity is an arrow-up-right mark beside **monotap.** Lucide icons support text labels. Decorative rings stay clipped inside the green call panel. The tilted phone illustration on the landing page is part of the scene data, not a remote image dependency.

## Interaction and content rules

- Landing: **Open Monotap** enters the app; **How it works** moves to setup steps; installation links open device-specific choices.
- Onboarding: show `0967 026 0645` as a **Trusted contact**, describe it as a personal contact, and provide a direct change action.
- Dashboard: display the selected contact and offer one call action. A call opens the device dialer; the user confirms it there. Desktop calling depends on a compatible calling app.
- Contacts: import only the contact the user selects where the platform supports it. Keep manual entry available. Preserve at least one contact, and make the selected one-tap contact explicit.
- Editor: save name, phone, optional relationship, and one-tap selection. Display a saved status only after storage succeeds; retain the previous contact state and editor contents if saving fails.
- Settings: explain local storage, possible device/browser backups, deletion on uninstall or browser-data clearing, installation, and reset behavior.
- Navigation: desktop sidebar and mobile bottom navigation share Dashboard, My contacts, and Settings. Use one mobile home-indicator decoration in reference artboards.
- Status: start with **Ready to personalize**. Use **Saved on this device** only after successful persistence.

The app calls a personal trusted contact. It does not dispatch emergency responders; nearby explanatory text directs users in immediate danger to local emergency services. The privacy copy avoids promising that operating-system or browser backups cannot include local data.

Implementation controls should keep visible focus states, explicit field labels, at least 44-pixel touch targets, sufficient text contrast, keyboard support, and reduced-motion behavior. Decorative elements should not enter the accessibility tree. The static artboards are visual references and do not certify those behaviors.

## Component mapping

| Design element | App component |
| --- | --- |
| Introductory website | `Landing` |
| First-run setup | `Onboarding` |
| Sidebar/bottom navigation | `AppShell` |
| One-tap call card and contact circle | `Dashboard`, `CallLink` |
| Contact list | `Contacts` |
| Add/edit contact dialog | `ContactEditor`, `Modal` |
| Privacy, installation, and reset | `Settings`, `InstallDialog` |
| Arrow mark and wordmark | `Brand` |

## Regeneration and validation

From the repository root, after installing dependencies:

```powershell
node docs/design/build-artboards.mjs
node docs/design/render-previews.mjs
```

The builder produces the eight SVGs, scene JSON, gallery, and import plugin from one source. The preview script renders the SVGs in Playwright Chromium using the bundled Manrope font. If the Playwright browser is unavailable, set `MONOTAP_BROWSER_PATH` to a compatible installed Chromium browser before rendering.

On 2026-11-07, both JavaScript generators/import code passed Node syntax checks. All eight SVGs rendered with Manrope loaded and no text extending beyond artboard boundaries. All eight PNG compositions were inspected, including the corrected call-panel clipping and the editor's unsaved-state wording. Results are in [preview-verification.json](design/preview-verification.json). These checks cover design artifacts; actual web/mobile interaction tests are documented separately by the application work.
