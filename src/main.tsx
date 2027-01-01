import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initAppLanguage } from './lib/i18n';
import {
  APP_BUILD,
  APP_VERSION,
  checkForAppUpdate,
  reconcileInstalledVersion,
} from './lib/appVersion';

initAppLanguage();
reconcileInstalledVersion();

// Clear any previously registered dev-mode service worker & stale caches so updated modules load cleanly
if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
        if (scriptUrl.includes('dev-sw') || scriptUrl.includes('sw.js')) {
          reg.unregister().catch(() => {});
        }
      });
    })
    .catch(() => {});

  if (typeof caches !== 'undefined') {
    caches
      .keys()
      .then((keys) => {
        keys.forEach((key) => {
          if (key.includes('workbox') || key.includes('precache')) {
            caches.delete(key).catch(() => {});
          }
        });
      })
      .catch(() => {});
  }
}

// Register production Service Worker with automatic background update checks every 30 min
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Prompt AppUpdateBanner and also notify any listener
      window.dispatchEvent(
        new CustomEvent('streamflow_update_available', {
          detail: {
            version: APP_VERSION,
            build: APP_BUILD + 1,
            notes: 'Hay una nueva actualización lista. Pulsa para recargar al instante.',
          },
        })
      );
      // Silently apply when tab becomes idle if user hasn't interacted, or let banner apply
      void updateSW;
    },
    onRegisteredSW(_swUrl, reg) {
      if (!reg) return;
      const runCheck = () => {
        reg.update().catch(() => {});
        void checkForAppUpdate();
      };
      // Check shortly after startup, then every 30 minutes and whenever app regains focus
      window.setTimeout(runCheck, 4000);
      window.setInterval(runCheck, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') runCheck();
      });
    },
  });
} else if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void checkForAppUpdate();
  }, 5000);
}

// Recover once if a cached page references a removed chunk after a fresh deployment
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    const key = 'streamflow_preload_reload_once';
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore restricted sessionStorage
    }
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
