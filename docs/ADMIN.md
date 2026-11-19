# Administrator accounts

The staff page uses the same account login as the app. Administrators and monitoring accounts can read account lists, dashboard metrics, call-location reports, audit history, and sanitized database sections. Only administrators can grant additional call uses, change tiers, or sign a user out across devices. Every API request rechecks the live session and role. Signup always creates an ordinary Free account; client-supplied roles, tiers, or demonstration markers do not grant access.

Names use Unicode NFKC normalization, trimmed and collapsed spaces, and a lowercase `name_key` protected by a database unique index. The school username is generated from the email local part and has its own case-insensitive unique index. Concurrent duplicate signups create exactly one account and session. Account names are unique identifiers, so two people who share a legal name should choose different account names.

Migration `0005_unique_accounts_admin.sql` adds roles, test markers, unique indexes, bonus allowances, and an administrator audit trail. Migration `0006_monitoring_subscriptions.sql` adds the monitoring role marker, demonstration accounts, tiers, student details, call-location reports, and tier-change auditing without rebuilding existing account tables. Existing users retain their accounts. Export a D1 backup before migrating. For databases predating migration 0005, the optional normalization step below normalizes legacy Unicode/whitespace names and deterministically suffixes conflicts while retaining account ids, passwords, sessions, contacts, and allowances.

```powershell
node scripts/admin-provision.mjs --normalize-only --apply
npm run auth:migrate
node scripts/admin-provision.mjs --normalize-names --apply
```

The script creates `monotap.admin` (administrator) and `monotap.test` (ordinary test account). It generates distinct random passwords and stores them in ignored `.wrangler/admin-accounts.json`, never in command arguments or source control. Rerunning verifies the saved credentials without overwriting or promoting any existing account. Do not use the ordinary test account as an administrator.

For the 2.1 release, an existing account already occupied a default username. The new accounts use `monotap.owner` (administrator) and `monotap.qa` (ordinary test account), with credentials saved privately to `.wrangler/admin-v21-accounts.json`. The earlier account retains its original role and password. Reuse the exact usernames and credential file when rerunning:

```powershell
node scripts/admin-provision.mjs --admin-username monotap.owner --test-username monotap.qa --output .wrangler/admin-v21-accounts.json --apply
```

## Version 2.2 requested accounts

The feature provisioning script derives the three requested roles from their usernames: `Admin1` is an administrator, `Testacc1` is an Ultra showcase user with unlimited call uses, and `MonitoringAcc1` has read-only monitoring access. Login also accepts the earlier `monitoracc1` spelling. Each uses the configured school domain. Their supplied passwords belong only in ignored `.wrangler/feature-accounts.json` under `accounts`, with `username` and `password` fields.

```powershell
npm run auth:migrate
node scripts/feature-provision.mjs --credentials .wrangler/feature-accounts.json
node scripts/feature-provision.mjs --credentials .wrangler/feature-accounts.json --apply
```

Review mode validates the requested identities without changing D1. Applied provisioning verifies existing matching credentials and permissions. If a requested username has different credentials or permissions, it stops; `--update-existing` intentionally replaces only those named accounts. Password updates revoke the affected account's previous sessions and pending verification codes. Provisioned demonstration accounts bypass email verification so the requested account walkthrough remains usable.

The call giver accepts either an account id or a complete STI/Gmail account email, grants 1–100 extra call-button uses, and requires a reason. An account may hold at most 1,000 unused extras. The tier's rolling daily uses are consumed first; extras follow and do not expire. A single database insert and trigger enforce consumption across concurrent web/native clients. Grants, tier changes, and cross-device sign-outs record the actor, target, reason, and time. Granting uses does not provide telephone service or complete a call.

The dashboard reports account totals, administrator/monitoring/test totals, active sessions, calls since midnight in UTC+8, remaining extras, and the latest 20 staff actions. Account search returns at most 100 results. Database sections paginate 50 records at a time and omit password hashes, verification-code hashes, session-token hashes, and rate-limit subject hashes. Administrators can revoke ordinary-user and monitoring sessions; administrator sessions are excluded. Administrative mutations share per-account and per-IP request limits.

Each successful dialer-opening request creates one location report with the account, time, network IP, and any approximate city/region/country supplied by Cloudflare. Coordinates and accuracy are included only when the caller allows location access. Denied, unavailable, and timed-out location requests are recorded without coordinates and do not block calling. Retrying the same call attempt id does not spend another allowance or duplicate the report. The staff location view shows the latest 100 reports; the database view provides pagination. Request-triggered cleanup removes reports older than 30 days. Saved contact names and telephone numbers are never included in these reports.
