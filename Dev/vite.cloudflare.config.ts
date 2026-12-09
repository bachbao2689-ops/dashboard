import { mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = path.join(root, 'dist-cloudflare');
const replacements = new Map([
  [path.join(root, 'src/services/supabase'), path.join(root, 'src/services/cloudflareTrialClient.ts')],
  [path.join(root, 'src/hooks/useWorkflowHub'), path.join(root, 'src/hooks/useCloudflareWorkflowHub.ts')],
]);
const publicAssets = ['favicon.svg', 'login-logo.svg', 'login-30.svg', 'login/concept-2.png'];

export default defineConfig({
  root,
  envPrefix: 'VITE_CLOUDFLARE_',
  publicDir: false,
  build: { outDir: output, emptyOutDir: true },
  define: {
    __APP_VERSION__: JSON.stringify('D1 staging'),
    __APP_BUILD_TIME__: JSON.stringify(''),
  },
  plugins: [{
    name: 'dashboard-cloudflare-trial',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return;
      return replacements.get(path.resolve(path.dirname(importer), source.replace(/\.tsx?$/, '')));
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return `<!doctype html>
<html lang="vi" data-material="metal">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <title>K COFFEE · Cloudflare staging</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/cloudflareMain.tsx"></script>
  </body>
</html>`;
      },
    },
    async writeBundle() {
      await Promise.all(publicAssets.map(async relativePath => {
        const destination = path.join(output, relativePath);
        await mkdir(path.dirname(destination), { recursive: true });
        await copyFile(path.join(root, 'public', relativePath), destination);
      }));
    },
  }, react()],
});
