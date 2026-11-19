ALTER TABLE auth_users ADD COLUMN is_monitor INTEGER NOT NULL DEFAULT 0 CHECK(is_monitor IN (0,1));
ALTER TABLE auth_users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1));
ALTER TABLE auth_users ADD COLUMN tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free','pro','ultra'));
ALTER TABLE auth_users ADD COLUMN grade_year TEXT NOT NULL DEFAULT '' CHECK(length(grade_year)<=40);
ALTER TABLE auth_users ADD COLUMN section TEXT NOT NULL DEFAULT '' CHECK(length(section)<=60);
ALTER TABLE auth_challenges ADD COLUMN grade_year TEXT NOT NULL DEFAULT '';
ALTER TABLE auth_challenges ADD COLUMN section TEXT NOT NULL DEFAULT '';
ALTER TABLE auth_challenges ADD COLUMN client TEXT NOT NULL DEFAULT 'web' CHECK(client IN ('web','native'));
CREATE TABLE auth_call_locations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  latitude REAL CHECK(latitude BETWEEN -90 AND 90),
  longitude REAL CHECK(longitude BETWEEN -180 AND 180),
  accuracy REAL CHECK(accuracy>=0),
  location_status TEXT NOT NULL CHECK(location_status IN ('shared','denied','unavailable','timeout')),
  ip TEXT,
  city TEXT,
  region TEXT,
  country TEXT
);
CREATE INDEX auth_call_locations_time ON auth_call_locations(created_at DESC,id);
CREATE TABLE auth_subscription_audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES auth_users(id),
  target_id TEXT NOT NULL REFERENCES auth_users(id),
  tier TEXT NOT NULL CHECK(tier IN ('free','pro','ultra')),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 3 AND 200),
  created_at INTEGER NOT NULL
);
CREATE INDEX auth_subscription_audit_time ON auth_subscription_audit(created_at DESC);
CREATE TRIGGER auth_apply_subscription AFTER INSERT ON auth_subscription_audit
BEGIN
  UPDATE auth_users SET tier=NEW.tier WHERE id=NEW.target_id;
END;
