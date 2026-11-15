# Monotap subscription ideas

These are product proposals, not active billing or features promised by the app.

| Plan | Suggested price to test | Purpose |
| --- | --- | --- |
| Free | ₱0 | School account, trusted contacts, the existing two rolling daily call-button uses, web and mobile access. |
| Monotap Plus | ₱49/month or ₱399/year | Personalization, home-screen widgets, optional check-in reminders, and an encrypted contact backup that users opt into. |
| School | Pilot first; quote per active student | An institution pays for its students. Account administration, audited bonus-call grants, onboarding support, and aggregated usage reporting. |

Start with a school-sponsored pilot and keep the student app free. The admin dashboard and audited call giver added in this release are a useful foundation. Interview 10 students and a school coordinator before committing to pricing. A Plus plan should pay for convenience and personalization; emergency-service dialing should always remain accessible through the phone itself.

Plus widgets, reminders, encrypted backup, organization separation, and subscription checkout are future implementation work. Saved contacts currently stay on the device. A subscription must not quietly change that privacy promise or imply that Monotap supplies telephone airtime, dispatch, or guaranteed emergency assistance.

For a later paid launch: keep billing status and entitlements on the server; verify payment-provider webhook signatures and handle retry events idempotently; show the renewal price, cancellation path, and renewal date before checkout. Android/iOS store distribution may require their respective billing systems for digital app features. Do not use browser storage or a client-supplied plan name to authorize paid features.
