export type PwaUpdateStatus =
  | 'offline'
  | 'up_to_date'
  | 'updated'
  | 'no_sw'
  | 'network_error';

export interface PwaUpdateResult {
  status: PwaUpdateStatus;
  message: string;
}

export interface PwaUpdateEnv {
  isOnline?: () => boolean;
  fetchProbe?: (url: string) => Promise<Pick<Response, 'ok'>>;
  cachesApi?: Pick<CacheStorage, 'keys' | 'delete'>;
  serviceWorker?: {
    getRegistrations: () => Promise<readonly ServiceWorkerRegistration[]>;
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  };
  reload?: () => void;
  timeoutMs?: number;
}

const PROTECTED_CACHE_PREFIXES = ['workbox-precache', 'ou-personalization-'];

function isProtectedCacheKey(key: string): boolean {
  return PROTECTED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function waitForWorkerInstalledOrActivated(
  worker: ServiceWorker,
  timeoutMs: number,
): Promise<'installed' | 'activated' | 'failed'> {
  if (worker.state === 'activated') return Promise.resolve('activated');
  if (worker.state === 'installed') return Promise.resolve('installed');
  if (worker.state === 'redundant') return Promise.resolve('failed');

  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: 'installed' | 'activated' | 'failed') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
      resolve(outcome);
    };

    const onStateChange = () => {
      if (worker.state === 'activated') finish('activated');
      else if (worker.state === 'installed') finish('installed');
      else if (worker.state === 'redundant') finish('failed');
    };

    const timer = setTimeout(() => finish('failed'), timeoutMs);
    worker.addEventListener('statechange', onStateChange);
    // Re-check immediately in case state changed synchronously before listener attached
    onStateChange();
  });
}

function waitForActivation(
  worker: ServiceWorker,
  swContainer: NonNullable<PwaUpdateEnv['serviceWorker']>,
  timeoutMs: number,
): Promise<boolean> {
  if (worker.state === 'activated') return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
      swContainer.removeEventListener('controllerchange', onControllerChange);
      resolve(ok);
    };

    const onStateChange = () => {
      if (worker.state === 'activated') finish(true);
      else if (worker.state === 'redundant') finish(false);
    };
    const onControllerChange = () => finish(true);

    const timer = setTimeout(() => finish(false), timeoutMs);
    worker.addEventListener('statechange', onStateChange);
    swContainer.addEventListener('controllerchange', onControllerChange);

    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      finish(false);
    }
  });
}

async function cleanupObsoleteCachesOnly(
  cachesApi: Pick<CacheStorage, 'keys' | 'delete'> | undefined,
): Promise<void> {
  if (!cachesApi) return;
  try {
    const keys = await cachesApi.keys();
    const obsoleteKeys = keys.filter((key) => !isProtectedCacheKey(key));
    if (obsoleteKeys.length > 0) {
      await Promise.all(obsoleteKeys.map((key) => cachesApi.delete(key)));
    }
  } catch {
    // Never abort update completion over secondary obsolete cache cleanup
  }
}

/**
 * Safely checks for a new PWA version WITHOUT deleting active offline caches upfront (QA01).
 * 1. Verifies network reachability before touching Service Workers.
 * 2. Calls `registration.update()` first to check whether a newer worker actually exists.
 * 3. If no newer worker is found, keeps Cache Storage 100% intact and reports up-to-date.
 * 4. If a newer worker is found, waits until it finishes installing & precaching, activates it,
 *    cleans only obsolete non-active caches (Workbox handles precache cleanup on activate),
 *    then reloads.
 */
export async function checkAndApplyPwaUpdate(
  env: PwaUpdateEnv = {},
): Promise<PwaUpdateResult> {
  const isOnline = env.isOnline ?? (() => typeof navigator !== 'undefined' && navigator.onLine);
  const timeoutMs = env.timeoutMs ?? 12000;
  const reload =
    env.reload ??
    (() => {
      if (typeof window !== 'undefined') window.location.reload();
    });
  const fetchProbe =
    env.fetchProbe ??
    ((url: string) =>
      fetch(url, {
        cache: 'no-store',
      }));
  const cachesApi =
    env.cachesApi ??
    (typeof window !== 'undefined' && 'caches' in window ? window.caches : undefined);
  const swContainer =
    env.serviceWorker ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : undefined);

  if (!isOnline()) {
    return {
      status: 'offline',
      message: 'Thiết bị đang ngoại tuyến. Bản cài đặt offline và dữ liệu cục bộ vẫn được giữ nguyên.',
    };
  }

  try {
    const probe = await fetchProbe(`/index.html?t=${Date.now()}`);
    if (!probe.ok) {
      return {
        status: 'network_error',
        message: 'Máy chủ phản hồi bất thường. Bản hiện tại và chế độ ngoại tuyến vẫn được giữ nguyên.',
      };
    }
  } catch {
    return {
      status: 'network_error',
      message: 'Không thể kết nối máy chủ để kiểm tra bản mới. Dữ liệu và bộ nhớ ngoại tuyến vẫn an toàn.',
    };
  }

  if (!swContainer) {
    return {
      status: 'no_sw',
      message: 'Trình duyệt không hỗ trợ Service Worker. Dữ liệu cục bộ vẫn được giữ nguyên.',
    };
  }

  let registrations: readonly ServiceWorkerRegistration[];
  try {
    registrations = await swContainer.getRegistrations();
  } catch {
    return {
      status: 'network_error',
      message: 'Không đọc được trạng thái Service Worker. Bản hiện tại vẫn được giữ nguyên.',
    };
  }

  if (registrations.length === 0) {
    return {
      status: 'no_sw',
      message: 'Bạn đang dùng bản mới nhất (chưa có Service Worker chạy nền).',
    };
  }

  let updatedAny = false;
  let encounteredFailure = false;

  for (const reg of registrations) {
    let discoveredWorker: ServiceWorker | null = reg.waiting ?? reg.installing ?? null;
    let controllerChanged = false;

    const onUpdateFound = () => {
      if (reg.installing) discoveredWorker = reg.installing;
    };
    const onControllerChange = () => {
      controllerChanged = true;
    };

    reg.addEventListener('updatefound', onUpdateFound);
    swContainer.addEventListener('controllerchange', onControllerChange);

    try {
      await reg.update();
    } catch {
      encounteredFailure = true;
      reg.removeEventListener('updatefound', onUpdateFound);
      swContainer.removeEventListener('controllerchange', onControllerChange);
      continue;
    }

    // Pick up any waiting/installing worker spawned synchronously by reg.update()
    discoveredWorker = discoveredWorker ?? reg.waiting ?? reg.installing ?? null;

    reg.removeEventListener('updatefound', onUpdateFound);
    swContainer.removeEventListener('controllerchange', onControllerChange);

    if (controllerChanged) {
      updatedAny = true;
      continue;
    }

    if (!discoveredWorker) {
      continue;
    }

    // Wait for the new SW to finish precaching all offline assets
    const installOutcome = await waitForWorkerInstalledOrActivated(discoveredWorker, timeoutMs);
    if (installOutcome === 'failed') {
      encounteredFailure = true;
      continue;
    }

    if (installOutcome === 'activated') {
      updatedAny = true;
      continue;
    }

    // Worker is installed & precached (waiting) -> activate it safely
    const activated = await waitForActivation(discoveredWorker, swContainer, timeoutMs);
    if (activated) {
      updatedAny = true;
    } else {
      encounteredFailure = true;
    }
  }

  if (updatedAny) {
    // Only clean obsolete legacy caches AFTER the new SW is fully installed & activated
    await cleanupObsoleteCachesOnly(cachesApi);
    reload();
    return {
      status: 'updated',
      message: 'Đã cài đặt phiên bản mới thành công, đang tải lại ứng dụng...',
    };
  }

  if (encounteredFailure) {
    return {
      status: 'network_error',
      message: 'Mạng bị gián đoạn khi kiểm tra hoặc tải bản mới. Bản hiện tại và chế độ ngoại tuyến vẫn được giữ nguyên.',
    };
  }

  return {
    status: 'up_to_date',
    message: 'Bạn đang dùng bản mới nhất. Bộ nhớ ngoại tuyến và dữ liệu cục bộ vẫn nguyên vẹn.',
  };
}

/**
 * Backward-compatible wrapper around `checkAndApplyPwaUpdate`.
 */
export async function forceRefreshPwaApp(env?: PwaUpdateEnv): Promise<PwaUpdateResult> {
  return checkAndApplyPwaUpdate(env);
}
