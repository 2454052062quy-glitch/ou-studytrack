import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initPwaInstallListener } from './lib/pwaInstall';
import './index.css';

// Capture Chrome/Android/Edge native install prompt as early as possible
initPwaInstallListener();

// Auto-update installed PWA (especially iPhone Home Screen standalone mode where WebViews stay frozen in RAM)
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const checkForSwUpdate = () => {
    if (!navigator.onLine) return;
    void navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      void reg.update();
    });
  };

  let lastUpdateCheckMs = 0;
  const throttledUpdateCheck = () => {
    const now = Date.now();
    if (now - lastUpdateCheckMs < 15_000) return;
    lastUpdateCheckMs = now;
    checkForSwUpdate();
  };

  window.addEventListener('load', () => {
    window.setTimeout(checkForSwUpdate, 1200);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      throttledUpdateCheck();
    }
  });
  window.addEventListener('pageshow', throttledUpdateCheck);
  window.addEventListener('online', throttledUpdateCheck);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
