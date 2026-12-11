/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope;

// Activate new builds immediately so updated env vars & bugfixes take effect on Mac & iPhone PWAs
self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Precache all static Vite assets for 100% offline app shell support
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA offline fallback: serve cached index.html for navigation requests (except /api/*)
const navigationHandler = createHandlerBoundToURL('/index.html');
registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [/^\/api\//],
  }),
);

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  badge?: string;
  requireInteraction?: boolean;
}

self.addEventListener('push', (event: PushEvent) => {
  let payload: PushPayload = {
    title: 'OU StudyTrack',
    body: 'Bạn có cập nhật deadline mới!',
    url: '/',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...(event.data.json() as PushPayload) };
    } catch {
      payload.body = event.data.text();
    }
  }

  // Extended options include Android vibrate & renotify for crisp native heads-up alerts
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body ?? 'Kiểm tra tiến độ học tập ngay.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.tag ?? `ou-track-${Date.now()}`,
    renotify: true,
    vibrate: [160, 80, 160],
    requireInteraction: payload.requireInteraction ?? false,
    data: {
      url: payload.url ?? '/',
    },
  };

  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'OU StudyTrack', options),
  );
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const targetUrl = (event.notification.data?.url as string | undefined) || '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // External URL (e.g., LMS link) -> open new window
        if (/^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(self.location.origin)) {
          return self.clients.openWindow(targetUrl);
        }

        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            return client.focus().then((focused) => {
              if ('navigate' in focused && targetUrl !== '/') {
                return focused.navigate(targetUrl);
              }
              return focused;
            });
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
