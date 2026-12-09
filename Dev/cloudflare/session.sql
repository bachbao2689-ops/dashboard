-- Fixture accounts and sessions for Cloudflare staging only.
create table if not exists staging_credentials (
  user_id integer primary key references users(id) on delete cascade,
  email text not null collate nocase unique
    check (lower(email) glob '?*@dashboard-fixture.invalid'),
  password_salt text not null
    check (length(password_salt) = 32 and password_salt not glob '*[^0-9a-f]*'),
  password_hash text not null
    check (length(password_hash) = 64 and password_hash not glob '*[^0-9a-f]*')
);

create table if not exists staging_sessions (
  token_hash text not null primary key
    check (length(token_hash) = 64 and token_hash not glob '*[^0-9a-f]*'),
  user_id integer not null references staging_credentials(user_id) on delete cascade,
  expires_at integer not null
);

create index if not exists staging_sessions_user on staging_sessions (user_id);
create index if not exists staging_sessions_expiry on staging_sessions (expires_at);
