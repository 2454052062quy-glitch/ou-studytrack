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
  icon?: string;
  image?: string;
  requireInteraction?: boolean;
}

interface SwPersonalization {
  enabled?: boolean;
  companionName?: string;
  notificationImageUrl?: string;
}

async function readLocalSwPersonalization(): Promise<SwPersonalization | null> {
  try {
    const cache = await caches.open('ou-personalization-v1');
    const res = await cache.match('/__ou_personalization.json');
    if (!res) return null;
    return (await res.json()) as SwPersonalization;
  } catch {
    return null;
  }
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

  event.waitUntil(
    (async () => {
      const localPers = await readLocalSwPersonalization();
      let title = payload.title ?? 'OU StudyTrack';
      let icon = payload.icon || '/icons/icon-192.png';
      let image = payload.image;

      if (localPers?.enabled) {
        const name = (localPers.companionName || '').trim();
        if (name && !title.includes(name)) {
          title = `💌 ${name} • ${title}`;
        }
        const localImg = (localPers.notificationImageUrl || '').trim();
        if (localImg && /^https:\/\//i.test(localImg)) {
          if (!image) image = localImg;
          if (!payload.icon) icon = localImg;
        }
      }

      // Extended options include Android vibrate, renotify & optional image banner
      const options: NotificationOptions & {
        vibrate?: number[];
        renotify?: boolean;
        image?: string;
      } = {
        body: payload.body ?? 'Kiểm tra tiến độ học tập ngay.',
        icon,
        badge: '/icons/icon-192.png',
        ...(image ? { image } : {}),
        tag: payload.tag ?? `ou-track-${Date.now()}`,
        renotify: true,
        vibrate: [160, 80, 160],
        requireInteraction: payload.requireInteraction ?? false,
        data: {
          url: payload.url ?? '/',
        },
      };

      await self.registration.showNotification(title, options);
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        client.postMessage({ type: 'OU_PUSH_DISPLAYED', tag: options.tag });
      }
    })(),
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
