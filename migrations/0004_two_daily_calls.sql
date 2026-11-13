-- Preserve the previously used call as one of the new two rolling daily uses.
CREATE TABLE auth_call_uses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  used_at INTEGER NOT NULL
);
CREATE INDEX auth_call_uses_user_time ON auth_call_uses(user_id, used_at);
INSERT INTO auth_call_uses(id,user_id,used_at)
  SELECT 'legacy-' || user_id,user_id,last_used_at FROM auth_call_access;
