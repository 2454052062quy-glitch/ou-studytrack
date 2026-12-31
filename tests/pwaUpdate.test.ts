import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkAndApplyPwaUpdate,
  forceRefreshPwaApp,
  type PwaUpdateEnv,
} from '../src/lib/pwaUpdate';

interface FakeSwWorker {
  state: ServiceWorkerState;
  listeners: Map<string, Set<() => void>>;
  postMessage: ReturnType<typeof vi.fn>;
  addEventListener: (type: string, cb: () => void) => void;
  removeEventListener: (type: string, cb: () => void) => void;
  transitionTo: (next: ServiceWorkerState) => void;
}

function createFakeWorker(initialState: ServiceWorkerState): FakeSwWorker {
  const listeners = new Map<string, Set<() => void>>();
  const worker: FakeSwWorker = {
    state: initialState,
    listeners,
    postMessage: vi.fn(),
    addEventListener(type, cb) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type, cb) {
      listeners.get(type)?.delete(cb);
    },
    transitionTo(next) {
      worker.state = next;
      for (const cb of listeners.get('statechange') ?? []) cb();
    },
  };
  return worker;
}

function createFakeCaches(initialKeys: string[]) {
  const store = new Set(initialKeys);
  return {
    store,
    keys: vi.fn(async () => Array.from(store)),
    delete: vi.fn(async (key: string) => store.delete(key)),
  };
}

describe('QA01: Safe PWA update check preserves offline cache', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does NOT clear Cache Storage and reports up-to-date when no new SW exists', async () => {
    const cachesMock = createFakeCaches([
      'workbox-precache-v2-https://oumate.vercel.app/',
      'ou-personalization-v1',
    ]);
    const reload = vi.fn();
    const reg = {
      active: createFakeWorker('activated'),
      installing: null,
      waiting: null,
      update: vi.fn(async () => undefined),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const env: PwaUpdateEnv = {
      isOnline: () => true,
      fetchProbe: vi.fn(async () => ({ ok: true }) as Response),
      cachesApi: cachesMock,
      serviceWorker: {
        getRegistrations: vi.fn(async () => [reg as unknown as ServiceWorkerRegistration]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      reload,
      timeoutMs: 200,
    };

    const result = await checkAndApplyPwaUpdate(env);

    expect(result.status).toBe('up_to_date');
    expect(result.message).toContain('bản mới nhất');
    // Critical QA01 invariant: active precache & personalization cache MUST remain untouched
    expect(cachesMock.delete).not.toHaveBeenCalled();
    expect(Array.from(cachesMock.store)).toEqual([
      'workbox-precache-v2-https://oumate.vercel.app/',
      'ou-personalization-v1',
    ]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('preserves offline cache and skips reload when offline', async () => {
    const cachesMock = createFakeCaches(['workbox-precache-v2-https://oumate.vercel.app/']);
    const reload = vi.fn();
    const fetchProbe = vi.fn();

    const result = await checkAndApplyPwaUpdate({
      isOnline: () => false,
      fetchProbe,
      cachesApi: cachesMock,
      reload,
    });

    expect(result.status).toBe('offline');
    expect(fetchProbe).not.toHaveBeenCalled();
    expect(cachesMock.delete).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('preserves offline cache if network drops mid-update or new SW install becomes redundant', async () => {
    const cachesMock = createFakeCaches(['workbox-precache-v2-https://oumate.vercel.app/']);
    const reload = vi.fn();
    const failingWorker = createFakeWorker('installing');
    const regListeners = new Map<string, Set<() => void>>();

    const reg = {
      active: createFakeWorker('activated'),
      installing: null as FakeSwWorker | null,
      waiting: null as FakeSwWorker | null,
      update: vi.fn(async () => {
        reg.installing = failingWorker;
        for (const cb of regListeners.get('updatefound') ?? []) cb();
        // Simulate offline failure during precaching -> worker transitions to redundant
        setTimeout(() => failingWorker.transitionTo('redundant'), 10);
      }),
      addEventListener(type: string, cb: () => void) {
        if (!regListeners.has(type)) regListeners.set(type, new Set());
        regListeners.get(type)!.add(cb);
      },
      removeEventListener(type: string, cb: () => void) {
        regListeners.get(type)?.delete(cb);
      },
    };

    const result = await checkAndApplyPwaUpdate({
      isOnline: () => true,
      fetchProbe: vi.fn(async () => ({ ok: true }) as Response),
      cachesApi: cachesMock,
      serviceWorker: {
        getRegistrations: vi.fn(async () => [reg as unknown as ServiceWorkerRegistration]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      reload,
      timeoutMs: 300,
    });

    expect(result.status).toBe('network_error');
    expect(cachesMock.delete).not.toHaveBeenCalled();
    expect(cachesMock.store.has('workbox-precache-v2-https://oumate.vercel.app/')).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it('waits for new SW to finish installing & activating, cleans only obsolete caches, then reloads', async () => {
    const cachesMock = createFakeCaches([
      'workbox-precache-v2-https://oumate.vercel.app/',
      'ou-personalization-v1',
      'ou-legacy-shell-v0',
    ]);
    const reload = vi.fn();
    const newWorker = createFakeWorker('installing');
    const regListeners = new Map<string, Set<() => void>>();
    const swListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

    const reg = {
      active: createFakeWorker('activated'),
      installing: null as FakeSwWorker | null,
      waiting: null as FakeSwWorker | null,
      update: vi.fn(async () => {
        reg.installing = newWorker;
        for (const cb of regListeners.get('updatefound') ?? []) cb();
        setTimeout(() => {
          reg.installing = null;
          reg.waiting = newWorker;
          newWorker.transitionTo('installed');
        }, 10);
      }),
      addEventListener(type: string, cb: () => void) {
        if (!regListeners.has(type)) regListeners.set(type, new Set());
        regListeners.get(type)!.add(cb);
      },
      removeEventListener(type: string, cb: () => void) {
        regListeners.get(type)?.delete(cb);
      },
    };

    newWorker.postMessage.mockImplementation((msg: { type?: string }) => {
      if (msg?.type === 'SKIP_WAITING') {
        setTimeout(() => {
          newWorker.transitionTo('activated');
          for (const cb of swListeners.get('controllerchange') ?? []) {
            if (typeof cb === 'function') cb(new Event('controllerchange'));
            else cb.handleEvent(new Event('controllerchange'));
          }
        }, 10);
      }
    });

    const result = await checkAndApplyPwaUpdate({
      isOnline: () => true,
      fetchProbe: vi.fn(async () => ({ ok: true }) as Response),
      cachesApi: cachesMock,
      serviceWorker: {
        getRegistrations: vi.fn(async () => [reg as unknown as ServiceWorkerRegistration]),
        addEventListener(type: string, cb: EventListenerOrEventListenerObject) {
          if (!swListeners.has(type)) swListeners.set(type, new Set());
          swListeners.get(type)!.add(cb);
        },
        removeEventListener(type: string, cb: EventListenerOrEventListenerObject) {
          swListeners.get(type)?.delete(cb);
        },
      },
      reload,
      timeoutMs: 500,
    });

    expect(result.status).toBe('updated');
    expect(newWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    // Active Workbox precache & personalization MUST stay intact; only obsolete cache purged
    expect(cachesMock.store.has('workbox-precache-v2-https://oumate.vercel.app/')).toBe(true);
    expect(cachesMock.store.has('ou-personalization-v1')).toBe(true);
    expect(cachesMock.store.has('ou-legacy-shell-v0')).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps forceRefreshPwaApp backward compatible and returns update result', async () => {
    const res = await forceRefreshPwaApp({
      isOnline: () => false,
      reload: vi.fn(),
    });
    expect(res.status).toBe('offline');
  });
});
