import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const devDir = resolve(root, 'Dev');
const prodToml = resolve(devDir, 'cloudflare/wrangler.production.toml');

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

console.log('[deploy:cf] Step 1/3: Building Dev/dist-cloudflare-full...');
const build = spawnSync('npx', ['vite', 'build', '--config', 'vite.cloudflare-full.config.ts'], {
  cwd: devDir,
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);

console.log('[deploy:cf] Step 2/3: Deploying Worker + assets to Cloudflare...');
const deploy = spawnSync(wranglerBin, [...wranglerPrefix, 'deploy', '--config', prodToml], {
  cwd: root,
  stdio: 'inherit',
});
if (deploy.status !== 0) process.exit(deploy.status ?? 1);

console.log('[deploy:cf] Step 3/3: Verifying live endpoints...');
const base = 'https://psc-dashboard-main.pscdashboard.workers.dev';
for (const path of ['/health', '/health/db', '/version.json']) {
  const res = await fetch(base + path);
  const text = await res.text();
  console.log(`  ${path} -> HTTP ${res.status}: ${text}`);
  if (!res.ok) process.exit(1);
}
console.log('[deploy:cf] Done.');
