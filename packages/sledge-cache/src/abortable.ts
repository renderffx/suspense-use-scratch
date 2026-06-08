import { isThenable } from '@sledge/use';

export class AbortError extends Error {
  constructor(message: string = 'Operation aborted') {
    super(message);
    this.name = 'AbortError';
  }
}

interface AbortableEntry<T> {
  status: 'pending' | 'fulfilled' | 'rejected';
  promise: Promise<T>;
  value: T | undefined;
  reason: unknown;
  signal: AbortSignal | undefined;
}

const registry = new Map<string, AbortableEntry<any>>();
const listeners = new Map<string, Set<() => void>>();

function assertValidKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error(`AbortableCache: key must be a non-empty string, got ${typeof key}`);
  }
}

function normalizeError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  if (typeof reason === 'string') return new Error(reason);
  return new Error(`Unhandled Promise rejection: ${String(reason)}`);
}

function notifyKey(key: string): void {
  const set = listeners.get(key);
  if (set !== undefined) {
    set.forEach((fn) => fn());
  }
}

export function fetchWithAbort<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  assertValidKey(key);

  const existing = registry.get(key) as AbortableEntry<T> | undefined;

  if (existing !== undefined && existing.status === 'fulfilled' && !signal?.aborted) {
    return existing.promise;
  }

  if (existing !== undefined && existing.status === 'pending') {
    if (signal === undefined || (existing.signal !== undefined && !existing.signal.aborted)) {
      return existing.promise;
    }
  }

  if (signal?.aborted) {
    const abortedPromise = Promise.reject<T>(new AbortError('Already aborted'));
    (abortedPromise as any).status = 'rejected';
    (abortedPromise as any).reason = new AbortError('Already aborted');
    abortedPromise.catch(() => {});
    return abortedPromise;
  }

  const promise = fetcher(signal ?? new AbortController().signal);

  if (!isThenable(promise)) {
    throw new Error(`AbortableCache: fetcher for key "${key}" must return a Promise`);
  }

  const entry: AbortableEntry<T> = {
    status: 'pending',
    promise,
    value: undefined,
    reason: undefined,
    signal,
  };

  (promise as any).status = 'pending';
  registry.set(key, entry);

  let aborted = false;

  if (signal !== undefined) {
    const onAbort = () => {
      aborted = true;
      if (registry.get(key) === entry) {
        registry.delete(key);
        listeners.delete(key);
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.finally(() => signal.removeEventListener('abort', onAbort));
  }

  promise.then(
    (value: T) => {
      if (aborted) return;
      if (registry.get(key) !== entry) return;
      entry.status = 'fulfilled';
      entry.value = value;
      (promise as any).status = 'fulfilled';
      (promise as any).value = value;
      notifyKey(key);
    },
    (reason: unknown) => {
      if (aborted) return;
      if (registry.get(key) !== entry) return;
      if (reason instanceof AbortError) {
        if (registry.get(key) === entry) {
          registry.delete(key);
          listeners.delete(key);
        }
        return;
      }
      const normalized = normalizeError(reason);
      entry.status = 'rejected';
      entry.reason = normalized;
      (promise as any).status = 'rejected';
      (promise as any).reason = normalized;
      notifyKey(key);
    },
  );

  return promise;
}

export function getAbortablePromise<T>(key: string): Promise<T> | undefined {
  const entry = registry.get(key) as AbortableEntry<T> | undefined;
  return entry?.promise;
}

export function readAbortableCache<T>(key: string): T | undefined {
  const entry = registry.get(key) as AbortableEntry<T> | undefined;
  if (entry !== undefined && entry.status === 'fulfilled') {
    return entry.value as T;
  }
  return undefined;
}

export function subscribeToAbortableKey(key: string, listener: () => void): () => void {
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

export function clearAbortableCache(key?: string): void {
  if (key !== undefined) {
    assertValidKey(key);
    registry.delete(key);
    listeners.delete(key);
  } else {
    registry.clear();
    listeners.clear();
  }
}

export function createAbortableFetcher<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = 3000,
): { promise: Promise<T>; abort: () => void } {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new AbortError('Timeout')),
    timeoutMs,
  );

  const promise = fetchWithAbort(key, fetcher, controller.signal);
  promise.finally(() => clearTimeout(timeout));

  return {
    promise,
    abort: () => {
      controller.abort(new AbortError('Cancelled'));
      clearTimeout(timeout);
    },
  };
}

export function isAborted(reason: unknown): boolean {
  return reason instanceof AbortError;
}
