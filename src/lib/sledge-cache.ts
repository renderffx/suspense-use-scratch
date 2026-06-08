import { normalizeError, setThenableStatus } from './utils';

const registry = new Map<string, CacheEntry<any>>();

const listeners = new Map<string, Set<() => void>>();

type CacheStatus = 'pending' | 'fulfilled' | 'rejected';

interface CacheEntry<T> {
  status: CacheStatus;
  promise: Promise<T>;
  value: T | undefined;
  reason: unknown;
}

function assertValidKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error(
      `SledgeCache: key must be a non-empty string, got ${typeof key}`
    );
  }
}

function notifyKey(key: string): void {
  const set = listeners.get(key);
  if (set !== undefined) {
    set.forEach(fn => fn());
  }
}

export function subscribeToKey(key: string, listener: () => void): () => void {
  let set = listeners.get(key);
  if (set === undefined) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set!.delete(listener);
    if (set!.size === 0) {
      listeners.delete(key);
    }
  };
}

function stampPromise<T>(promise: Promise<T>, status: CacheStatus, payload?: T | unknown): void {
  setThenableStatus(promise, status, payload);
}

export function getThenable<T>(
  key: string,
  fetcher: () => Promise<T>
): Promise<T> {
  assertValidKey(key);

  const cached = registry.get(key) as CacheEntry<T> | undefined;
  if (cached !== undefined) {
    return cached.promise;
  }

  const promise = fetcher();

  if (typeof promise?.then !== 'function') {
    throw new Error(
      `SledgeCache: fetcher for key "${key}" must return a Promise/thenable`
    );
  }

  const fresh: CacheEntry<T> = {
    status: 'pending',
    promise,
    value: undefined,
    reason: undefined,
  };

  stampPromise(promise, 'pending');

  registry.set(key, fresh);

  promise.then(
    (value: T) => {
      fresh.status = 'fulfilled';
      fresh.value = value;
      stampPromise(promise, 'fulfilled', value);
      notifyKey(key);
    },
    (reason: unknown) => {
      const normalized = normalizeError(reason);
      fresh.status = 'rejected';
      fresh.reason = normalized;
      stampPromise(promise, 'rejected', normalized);
      notifyKey(key);
    }
  );

  return promise;
}

export function getResource<T>(
  key: string,
  fetcher: () => Promise<T>
): T {
  assertValidKey(key);

  const cached = registry.get(key) as CacheEntry<T> | undefined;

  if (cached !== undefined) {
    if (cached.status === 'fulfilled') {
      return cached.value as T;
    }
    if (cached.status === 'rejected') {
      throw cached.reason;
    }
    throw cached.promise;
  }

  const thenable = getThenable(key, fetcher);
  throw thenable;
}

export function readCache<T>(key: string): T | undefined {
  const entry = registry.get(key) as CacheEntry<T> | undefined;
  if (entry !== undefined && entry.status === 'fulfilled') {
    return entry.value as T;
  }
  return undefined;
}

export function clearCache(key?: string): void {
  if (key !== undefined) {
    assertValidKey(key);
    registry.delete(key);
    listeners.delete(key);
  } else {
    registry.clear();
    listeners.clear();
  }
}

export function updateResource<T>(key: string, newData: T): void {
  assertValidKey(key);

  const existing = registry.get(key) as CacheEntry<T> | undefined;

  if (existing !== undefined) {
    existing.value = newData;
    existing.status = 'fulfilled';
    existing.reason = undefined;

    stampPromise(existing.promise, 'fulfilled', newData);

    notifyKey(key);
    return;
  }

  const promise = Promise.resolve(newData);
  stampPromise(promise, 'fulfilled', newData);

  registry.set(key, {
    status: 'fulfilled',
    promise,
    value: newData,
    reason: undefined,
  });

  notifyKey(key);
}
