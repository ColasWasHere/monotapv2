# Monotap tiers and subscription ideas

Version 2.2 implements server-controlled account tiers and additional call grants. Payments and automatic subscription billing are not enabled.

| Plan | Included call uses | Access |
| --- | --- | --- |
| Free | 2 per rolling 24 hours | Trusted contacts, call-location reporting, web/native app, and red/black with automatic day/night. |
| Pro | 10 per rolling 24 hours | Free features plus STI blue/yellow and monochrome theme choices. |
| Ultra | 30 per rolling 24 hours | Pro features with a larger daily call allowance. |
| Ultra showcase | Unlimited | The provisioned `Testacc1` demonstration account has every theme and does not exhaust its allowance. |

Every ordinary call use refreshes 24 hours after consumption across all account sessions and devices. Administrators can grant extra uses by registered STI/Gmail email, or change an account's tier with a recorded reason. Unused extras remain until consumed and follow the daily allowance. The account page describes these tiers and the current entitlement; client-supplied plan names cannot change call limits. Themes are local display preferences, with their tier choices exposed through the account settings.

Possible paid offers to evaluate next are one-time 5/20/50-use packs, a Pro monthly option, and a school-sponsored Ultra allowance. Keep pricing uncommitted until students and a school coordinator have reviewed the value. Packs would buy access to Monotap's dialer action; they would not provide telephone airtime. The device's own phone app remains available independently of Monotap's allowance.

School-sponsored access, contact backup, widgets, reminders, institution separation, payment checkout, and automatic subscription renewals remain future work. Saved contacts stay on the device. STI Ortigas–Cainta branding identifies the intended school context; deployment does not establish an institutional agreement.

For a later paid launch: keep billing status and entitlements on the server; verify payment-provider webhook signatures and handle retry events idempotently; show the renewal price, cancellation path, and renewal date before checkout. Android/iOS store distribution may require their respective billing systems for digital app features. Do not use browser storage or a client-supplied plan name to authorize paid features.
