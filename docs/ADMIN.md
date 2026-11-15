# Administrator accounts

The administrator page uses the same school-email login as the app. Only an account whose role is stored as `admin` in D1 can read account lists, dashboard metrics, or audit history, grant additional call uses, or sign a user out across devices. Every API request rechecks the live session and role. Signup always creates an ordinary account; sending `role` or `isTest` from a client cannot create an administrator.

Names use Unicode NFKC normalization, trimmed and collapsed spaces, and a lowercase `name_key` protected by a database unique index. The school username is generated from the email local part and has its own case-insensitive unique index. Concurrent duplicate signups create exactly one account and session. Account names are unique identifiers, so two people who share a legal name should choose different account names.

Migration `0005_unique_accounts_admin.sql` adds roles, test markers, unique indexes, bonus allowances, and an administrator audit trail. Existing accounts remain ordinary users. Export a D1 backup before migrating. The optional normalization step below normalizes legacy Unicode/whitespace names and deterministically suffixes conflicts while retaining account ids, passwords, sessions, contacts, and allowances. Running it before migration avoids collisions between existing legacy names; running it again after migration backfills canonical Unicode keys.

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

The call giver grants 1–100 extra call-button uses with a required reason. An account may hold at most 1,000 unused extras. The two rolling daily uses are consumed first; extras are consumed after them and do not expire. A single database insert and trigger enforce consumption across concurrent web/native clients. Grants and cross-device sign-outs record the actor, target, amount, reason, and time. Granting uses does not provide telephone service or complete a call.

The dashboard reports account totals, administrator/test totals, active sessions, calls since midnight in UTC+8, remaining extras, and the latest 20 administrator actions. Account search returns at most 100 results and does not return credential hashes. Administrators can revoke ordinary-user sessions; administrator sessions are excluded from that control. Administrative mutations share per-account and per-IP request limits.
