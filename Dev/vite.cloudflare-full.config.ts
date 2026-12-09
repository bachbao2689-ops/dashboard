import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, 'dist-cloudflare-full');
const buildTime = new Date().toISOString();
const buildVersion = 'cloudflare-staging-' + buildTime;
const originalClient = path.join(root, 'src/services/supabase');
const draftClient = path.join(root, 'src/services/cloudflareTrialClient.ts');
const offlineAssetData = path.join(root, 'src/data/mock_generated.json');
const emptyOfflineAssetData = '\0dashboard-draft-empty-assets';
const staticAssets = [
  'app-icon-1024.png', 'app-icon.svg', 'apple-touch-icon.png',
  'calendar/calendar-wrapper.js', 'calendar/calendar.css', 'calendar/calendar.js',
  'favicon.svg', 'icons.svg', 'login-30.svg', 'login-logo.svg', 'login/concept-2.png', 'login/google-g.png',
  'logo-dark.svg', 'logo-light.svg', 'logo-phuc-sinh-consumer-text.svg', 'logo-phuc-sinh.svg',
  'logo-ps-square.svg', 'logo.svg', 'manifest.json', 'manifest.webmanifest',
  'pwa-192.png', 'pwa-512.png', 'sw.js',
];

export default defineConfig({
  root,
  envDir: false,
  envPrefix: 'VITE_DASHBOARD_UNUSED_DRAFT_',
  publicDir: false,
  build: { outDir: output, emptyOutDir: true, sourcemap: false, manifest: false },
  define: {
    'import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION': JSON.stringify('true'),
    __APP_VERSION__: JSON.stringify(buildVersion),
    __APP_BUILD_TIME__: JSON.stringify(buildTime),
  },
  plugins: [{
    name: 'dashboard-cloudflare-full',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return;
      const resolved = path.resolve(path.dirname(importer), source);
      if (resolved === offlineAssetData) return emptyOfflineAssetData;
      if (resolved.replace(/\.tsx?$/, '') === originalClient) return draftClient;
    },
    load(id) {
      if (id === emptyOfflineAssetData) return 'export default { assets: [] };';
    },
    async writeBundle() {
      await writeFile(path.join(output, 'version.json'), JSON.stringify({ version: buildVersion, builtAt: buildTime }));
      await Promise.all(staticAssets.map(async relative => {
        const destination = path.join(output, relative);
        await mkdir(path.dirname(destination), { recursive: true });
        await copyFile(path.join(root, 'public', relative), destination);
      }));
    },
  }, react()],
});
