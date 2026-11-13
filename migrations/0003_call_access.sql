-- A rolling allowance shared by every session and device for an account.
CREATE TABLE auth_call_access (
  user_id TEXT PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
  last_used_at INTEGER NOT NULL
);
