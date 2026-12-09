CREATE TABLE IF NOT EXISTS dashboard_auth_google (
  user_id INTEGER PRIMARY KEY REFERENCES dashboard_auth_accounts(user_id) ON DELETE CASCADE,
  google_subject TEXT NOT NULL UNIQUE,
  linked_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS dashboard_auth_google_sessions (
  token_digest TEXT PRIMARY KEY NOT NULL CHECK (length(token_digest) = 64 AND token_digest NOT GLOB '*[^0-9a-f]*'),
  user_id INTEGER NOT NULL REFERENCES dashboard_auth_google(user_id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS dashboard_auth_google_sessions_expiry ON dashboard_auth_google_sessions(expires_at);
