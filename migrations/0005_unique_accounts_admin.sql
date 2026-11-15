-- Keep existing accounts; only conflicting display names receive an id suffix.
ALTER TABLE auth_users ADD COLUMN username TEXT GENERATED ALWAYS AS (lower(substr(email,1,instr(email,'@')-1))) VIRTUAL;
CREATE UNIQUE INDEX auth_users_username_unique ON auth_users(username COLLATE NOCASE);
ALTER TABLE auth_users ADD COLUMN name_key TEXT NOT NULL DEFAULT '';
ALTER TABLE auth_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'));
ALTER TABLE auth_users ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK(is_test IN (0,1));
UPDATE auth_users SET name=trim(name);
UPDATE auth_users SET name=substr(name,1,38) || ' [' || id || ']'
  WHERE id IN (SELECT id FROM (SELECT id,row_number() OVER (PARTITION BY lower(trim(name)) ORDER BY created_at,id) AS position FROM auth_users) WHERE position>1);
UPDATE auth_users SET name_key=lower(name);
CREATE UNIQUE INDEX auth_users_name_key_unique ON auth_users(name_key);
CREATE UNIQUE INDEX auth_users_name_unique ON auth_users(name COLLATE NOCASE);

ALTER TABLE auth_call_uses ADD COLUMN source TEXT NOT NULL DEFAULT 'daily' CHECK(source IN ('daily','bonus'));
CREATE TABLE auth_call_bonus (
  user_id TEXT PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
  remaining INTEGER NOT NULL DEFAULT 0 CHECK(remaining BETWEEN 0 AND 1000)
);
CREATE TABLE auth_admin_audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES auth_users(id),
  target_id TEXT NOT NULL REFERENCES auth_users(id),
  action TEXT NOT NULL CHECK(action IN ('call-grant','sessions-revoke')),
  amount INTEGER NOT NULL DEFAULT 0 CHECK(amount BETWEEN 0 AND 100),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 3 AND 200),
  created_at INTEGER NOT NULL
);
CREATE INDEX auth_admin_audit_time ON auth_admin_audit(created_at DESC);
CREATE TRIGGER auth_admin_grant_bonus AFTER INSERT ON auth_admin_audit WHEN NEW.action='call-grant'
BEGIN
  INSERT INTO auth_call_bonus(user_id,remaining) VALUES(NEW.target_id,NEW.amount)
    ON CONFLICT(user_id) DO UPDATE SET remaining=remaining+NEW.amount;
END;
CREATE TRIGGER auth_consume_bonus AFTER INSERT ON auth_call_uses WHEN NEW.source='bonus'
BEGIN
  UPDATE auth_call_bonus SET remaining=remaining-1 WHERE user_id=NEW.user_id;
END;
