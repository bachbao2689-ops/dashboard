import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = import.meta.dirname;
const trialClient = resolve(root, 'src/services/cloudflareTrialClient.ts');

export default defineConfig({
  root,
  plugins: [react()],
  resolve: {
    alias: [
      { find: '../services/supabase', replacement: trialClient },
      { find: '../../services/supabase', replacement: trialClient },
      { find: '../../../services/supabase', replacement: trialClient },
      { find: './supabase', replacement: trialClient },
      { find: '../services/supabase.ts', replacement: trialClient },
      { find: '../../services/supabase.ts', replacement: trialClient },
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
      },
      '/health': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
      },
    },
  },
});
