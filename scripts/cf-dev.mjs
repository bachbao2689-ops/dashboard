import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const devDir = resolve(root, 'Dev');
const cfDir = resolve(devDir, 'cloudflare');
const localToml = resolve(cfDir, 'wrangler.local.toml');

function resolveWrangler() {
  const candidates = [
    resolve(devDir, 'node_modules/.bin/wrangler'),
    '/private/tmp/dashboard-d1-rehearsal.Vm5t7D/node_modules/.bin/wrangler',
  ];
  for (const bin of candidates) {
    if (existsSync(bin)) return [bin, []];
  }
  return ['npx', ['wrangler']];
}

const [wranglerBin, wranglerPrefix] = resolveWrangler();

// Ensure local D1 SQLite has schema initialized (idempotent)
const check = spawnSync(
  wranglerBin,
  [...wranglerPrefix, 'd1', 'execute', 'psc-dashboard-local', '--local', '--config', localToml, '--command', "SELECT name FROM sqlite_master WHERE type='table' AND name='users';"],
  { cwd: root, encoding: 'utf8' }
);

if (!check.stdout?.includes('users')) {
  console.log('[dev:cf] Initializing local D1 SQLite schema...');
  for (const file of ['schema.sql', 'production-accounts.sql', 'production-passwords.sql', 'production-google.sql', 'production-local-accounts.sql']) {
    const res = spawnSync(
      wranglerBin,
      [...wranglerPrefix, 'd1', 'execute', 'psc-dashboard-local', '--local', '--config', localToml, '--file', resolve(cfDir, file)],
      { cwd: root, stdio: 'inherit' }
    );
    if (res.status !== 0) process.exit(res.status ?? 1);
  }
  const extraSql = `
    ALTER TABLE chat_channels ADD COLUMN icon TEXT;
    CREATE TABLE IF NOT EXISTS chat_channel_members (
      channel_id TEXT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'member')),
      added_by INTEGER REFERENCES users(id),
      added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      PRIMARY KEY (channel_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS dashboard_admin_preview_sessions (
      token_digest TEXT PRIMARY KEY NOT NULL,
      admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      expires_at INTEGER NOT NULL
    ) STRICT;
  `;
  spawnSync(
    wranglerBin,
    [...wranglerPrefix, 'd1', 'execute', 'psc-dashboard-local', '--local', '--config', localToml, '--command', extraSql],
    { cwd: root, stdio: 'inherit' }
  );
  console.log('[dev:cf] Local D1 schema ready.');
}

console.log('[dev:cf] Starting Wrangler D1 Local Worker (http://127.0.0.1:8787) + Vite (http://localhost:5174)...');
const worker = spawn(
  wranglerBin,
  [...wranglerPrefix, 'dev', '--config', localToml, '--port', '8787', '--local'],
  { cwd: root, stdio: 'inherit' }
);
const vite = spawn(
  'npx',
  ['vite', '--config', 'vite.cloudflare-local.config.ts'],
  { cwd: devDir, stdio: 'inherit' }
);

const shutdown = (code = 0) => {
  worker.kill('SIGTERM');
  vite.kill('SIGTERM');
  process.exit(code);
};
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
worker.on('exit', code => { if (code) shutdown(code); });
vite.on('exit', code => { if (code) shutdown(code); });
