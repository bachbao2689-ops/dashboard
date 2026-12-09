import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const requestedPath = process.argv[2];
if (!requestedPath || !path.isAbsolute(requestedPath)) {
  throw new Error('Supply an absolute path to a new private fixture directory outside the repository');
}
const parent = await realpath(path.dirname(path.resolve(requestedPath)));
const output = path.join(parent, path.basename(path.resolve(requestedPath)));
const sourceRoot = await realpath(fileURLToPath(new URL('../..', import.meta.url)));
const fromSource = path.relative(sourceRoot, output);
if (!fromSource.startsWith('..' + path.sep) && !path.isAbsolute(fromSource)) {
  throw new Error('Fixture passwords must be generated outside the source repository');
}
const accounts = [
  { id: -9001, email: 'owner@dashboard-fixture.invalid' },
  { id: -9002, email: 'pic@dashboard-fixture.invalid' },
  { id: -9003, email: 'outsider@dashboard-fixture.invalid' },
].map(account => ({ ...account, password: randomBytes(24).toString('hex') }));

const rows = accounts.map(({ id, email, password }) => {
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(password, salt, 100_000, 32, 'sha256').toString('hex');
  return `(${id}, '${email}', '${salt.toString('hex')}', '${digest}')`;
});
const sql = `DELETE FROM staging_sessions WHERE user_id IN (-9001, -9002, -9003);
INSERT INTO staging_credentials (user_id, email, password_salt, password_hash)
VALUES ${rows.join(',\n')}
ON CONFLICT(user_id) DO UPDATE
SET email = excluded.email, password_salt = excluded.password_salt, password_hash = excluded.password_hash;
`;
await mkdir(output, { mode: 0o700 });
await writeFile(path.join(output, 'accounts.json'), JSON.stringify(accounts, null, 2), { mode: 0o600, flag: 'wx' });
await writeFile(path.join(output, 'credentials.sql'), sql, { mode: 0o600, flag: 'wx' });
