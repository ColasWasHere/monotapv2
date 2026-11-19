# Monitoring, roles, and account access

Migration `0006_monitoring_subscriptions.sql` preserves existing users and foreign keys while adding a monitoring flag, a server-controlled showcase flag, subscription tiers, student enrollment fields, call-location reports, and subscription audit records. The public role is `admin`, `monitor`, or `user`. New signups receive ordinary Free accounts regardless of submitted role, tier, or showcase fields.

Administrators and monitors can read dashboard metrics, accounts, recent administrative activity, and call locations. The database explorer has paginated, read-only views for accounts, call uses, balances, sessions, administrative audit records, subscription audit records, locations, rate-limit counts, verification challenge status, and legacy call access. These views never return password hashes, salts, session tokens, rate-limit hashes, verification-code hashes, or verification claim keys.

Only administrators can grant additional calls, change a tier, or revoke sessions. These changes recheck the live role and session inside their database write. Call grants accept either an account id or an existing account's full Gmail/school email, require a reason, allow 1–100 calls per grant, and enforce a balance cap of 1,000. They do not create an account or send email. Subscription changes are audited and cannot downgrade a showcase account from Ultra.

## Call reporting

The call-consumption endpoint accepts a location status (`shared`, `denied`, `unavailable`, or `timeout`). Shared reports require finite latitude, longitude, and accuracy values. The server captures the Cloudflare connection IP and approximate city, region, and country where available. It stores no contact name or phone number. A denied/unavailable precise location still produces a report for a permitted call-button use; location is not fabricated.

Allowance consumption and report creation share an atomic D1 batch. The optional UUID `attemptId` makes retrying the same request idempotent for the signed-in account. Rejected or exhausted requests create no report. A report records the call-button attempt, not proof that a telephone call connected or that responders were dispatched.

Location reports expire after 30 days through opportunistic cleanup. Active rolling allowance records expire after 24 hours; reports are separate and remain visible for the longer retention period. Monitoring lists the latest 100 reports, with older retained records available through the paginated database explorer.

## Tiers and showcase accounts

| Account tier | Rolling 24-hour call-button uses |
| --- | --- |
| Free | 2 |
| Pro | 10 |
| Ultra | 30 |
| Server-marked showcase account | Unlimited, with every attempt reported |

Each limited-tier use refreshes 24 hours after it is consumed. Bonus calls are consumed after the current tier's daily allowance and do not expire. Entitlements are evaluated from the current D1 account at each request, so changing browser storage or submitting a plan name cannot upgrade an account. These are app access entitlements; no payment checkout or purchased telephone airtime is supplied.

## Email verification

School addresses and Gmail are accepted; a short username is expanded to the school domain. When Gmail OAuth is configured, signup remains pending until a six-digit email code is verified. Ordinary password login also requires a code, and the email-only login method supports passwordless sign-in. Codes expire after ten minutes, allow at most five attempts, and cannot be replayed. Resends wait one minute and invalidate the previous challenge. Grade/year and section are saved after verification.

`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` must be configured as Pages secrets. `GMAIL_SENDER` must be `daviecrobar@gmail.com` in the Pages variables. The existing `scripts/auth-gmail-setup.mjs` performs the OAuth authorization and writes credentials privately; actual Gmail delivery remains unavailable until this setup is completed. Without these credentials the existing password signup/login flow remains available and capabilities report email verification as unavailable. The code never claims email delivery in this state.

Provisioned project showcase accounts have a server-controlled demo marker so their requested password logins remain available without email codes. This marker is not accepted from signup data. The monitoring username alias `monitoracc1` resolves to `monitoringacc1` for login.

## Provision the requested accounts

Keep the three username/password objects in an ignored `.wrangler/feature-accounts.json` file under an `accounts` array. Password values are intentionally omitted from source documentation. The script derives administrator, monitoring, and Ultra showcase permissions from the three requested usernames, rather than accepting client-supplied permissions.

```powershell
npm run auth:migrate
node scripts/feature-provision.mjs --credentials .wrangler/feature-accounts.json --apply
```

For a local Worker database, migrate with `wrangler d1 migrations apply AUTH_DB --local` and add `--local` to the provisioning command. Rerunning matching credentials is idempotent. The `--update-existing` option intentionally replaces credentials and permissions for the same named accounts while preserving their ids; it should only be used when such replacement is desired. Password updates revoke prior sessions through the existing database trigger. Passwords are hashed privately and are never passed to Wrangler as command arguments or printed in tool output.
