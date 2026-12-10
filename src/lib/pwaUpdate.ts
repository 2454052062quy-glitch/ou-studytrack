/**
 * Safely checks for a new PWA version and refreshes the app.
 * - Online & reachable: updates Service Worker, clears stale Workbox asset caches (NEVER touches IndexedDB/login), then reloads.
 * - Offline / unreachable: keeps offline cache intact and performs a safe reload.
 */
export async function forceRefreshPwaApp(): Promise<void> {
  if (navigator.onLine) {
    try {
      const probe = await fetch(`/index.html?t=${Date.now()}`, {
        cache: 'no-store',
      });

      if (probe.ok) {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(
            regs.map(async (reg) => {
              await reg.update();
              if (reg.waiting) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
            }),
          );
        }
      }
    } catch {
      // Network unreachable — keep offline cache intact before reloading
    }
  }

  window.location.reload();
}
