// Polyfill crypto.randomUUID for non-HTTPS LAN dev previews (http://192.168.x.x)
if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID !== 'function') {
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    configurable: true,
    value: (): `${string}-${string}-${string}-${string}-${string}` => {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as `${string}-${string}-${string}-${string}-${string}`;
    },
  });
}

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/theme.css'
import './styles/dashboard-motion.css'
import './styles/dashboard-liquid-glass-metal.css'
import App from './App.tsx'
import { initMagneticHover } from './lib/magneticHover'
import { initEdgeCropBlur } from './lib/edgeCropBlur'
import {registerPushWorker} from './services/pushNotifications'

// Auto-recover from stale Vite chunks when new version is deployed
window.addEventListener('vite:preloadError', () => {
  const lastReload = Number(sessionStorage.getItem('last_chunk_reload') || '0');
  if (Date.now() - lastReload > 10000) {
    sessionStorage.setItem('last_chunk_reload', String(Date.now()));
    window.location.reload();
  }
});

initMagneticHover();
initEdgeCropBlur();
void registerPushWorker().catch(()=>{});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
