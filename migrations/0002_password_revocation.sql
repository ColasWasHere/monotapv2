-- Password updates and session/challenge revocation share one SQLite statement.
CREATE TRIGGER IF NOT EXISTS auth_password_revocation
AFTER UPDATE OF password_hash, password_salt ON auth_users
WHEN OLD.password_hash != NEW.password_hash OR OLD.password_salt != NEW.password_salt
BEGIN
  DELETE FROM auth_sessions WHERE user_id = NEW.id;
  DELETE FROM auth_challenges WHERE email = NEW.email;
END;
