import { describe, it, expect, vi } from 'vitest';
import {
  fetchWithAbort,
  getAbortablePromise,
  readAbortableCache,
  subscribeToKey,
  clearAbortableCache,
  createAbortableFetcher,
  isAborted,
  AbortError,
} from '../../src/learn/03-abortable-sledge';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

beforeEach(() => {
  clearAbortableCache();
});

describe('basic fetch with abort', () => {
  it('stores and returns promise', () => {
    const p = fetchWithAbort('a', () => Promise.resolve('x'));
    expect(p).toBeInstanceOf(Promise);
    expect(getAbortablePromise('a')).toBe(p);
  });

  it('returns cached fulfilled value on repeat call', async () => {
    const fn = vi.fn(() => Promise.resolve('cached'));
    fetchWithAbort('b', fn);
    await delay(10);
    const p2 = fetchWithAbort('b', fn);
    const val = await p2;
    expect(val).toBe('cached');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('reads fulfilled value from cache', async () => {
    fetchWithAbort('c', () => Promise.resolve(42));
    await delay(10);
    expect(readAbortableCache('c')).toBe(42);
  });
});

describe('abort behavior', () => {
  it('aborts in-progress fetch via signal', async () => {
    const controller = new AbortController();
    const slow = new Promise<string>(() => {});

    const p = fetchWithAbort('slow', () => slow, controller.signal);
    expect(getAbortablePromise('slow')).toBe(p);

    controller.abort(new AbortError('Cancelled'));
    await delay(10);

    expect(readAbortableCache('slow')).toBeUndefined();
  });

  it('returns aborted promise when signal is already aborted', () => {
    const controller = new AbortController();
    controller.abort();

    const p = fetchWithAbort('pre', () => Promise.resolve('x'), controller.signal);
    expect(isAborted((p as any).reason)).toBe(true);
  });

  it('skips re-fetch when pending and same signal is not aborted', () => {
    const fn = vi.fn(() => new Promise(() => {}));
    fetchWithAbort('same', fn);
    fetchWithAbort('same', fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('re-fetches when pending signal was aborted', async () => {
    const controller = new AbortController();
    const fn = vi.fn(() => new Promise(() => {}));

    fetchWithAbort('retry', fn, controller.signal);
    controller.abort(new AbortError('Cancelled'));
    await delay(10);

    fetchWithAbort('retry', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('stale resolution does not overwrite new fetch', async () => {
    let resolveStale: (v: string) => void;
    const stalePromise = new Promise<string>((r) => { resolveStale = r; });

    const controller = new AbortController();
    fetchWithAbort('stale-test', () => stalePromise, controller.signal);
    controller.abort(new AbortError('Cancelled'));

    let resolveFresh: (v: string) => void;
    const freshPromise = new Promise<string>((r) => { resolveFresh = r; });

    fetchWithAbort('stale-test', () => freshPromise);
    resolveStale!('stale');
    await delay(10);

    expect(readAbortableCache('stale-test')).toBeUndefined();

    resolveFresh!('fresh');
    await delay(10);

    expect(readAbortableCache('stale-test')).toBe('fresh');
  });
});

describe('createAbortableFetcher helper', () => {
  it('returns promise and abort function', () => {
    const { promise, abort } = createAbortableFetcher('x', () => new Promise(() => {}));
    expect(promise).toBeInstanceOf(Promise);
    expect(abort).toBeTypeOf('function');
  });

  it('aborting clears the cache entry', async () => {
    const { abort } = createAbortableFetcher('y', () => new Promise(() => {}));
    abort();
    await delay(10);
    expect(readAbortableCache('y')).toBeUndefined();
  });

  it('timeout aborts the fetch', async () => {
    const fn = vi.fn(() => new Promise(() => {}));
    createAbortableFetcher('timeout-test', fn, 10);
    await delay(50);
    expect(readAbortableCache('timeout-test')).toBeUndefined();
  });

  it('resolves before timeout', async () => {
    const p = createAbortableFetcher('fast', () => Promise.resolve('ok'), 1000);
    await expect(p.promise).resolves.toBe('ok');
  });
});

describe('isAborted helper', () => {
  it('detects AbortError', () => {
    expect(isAborted(new AbortError())).toBe(true);
  });

  it('returns false for regular errors', () => {
    expect(isAborted(new Error('regular'))).toBe(false);
  });

  it('returns false for non-errors', () => {
    expect(isAborted('string')).toBe(false);
    expect(isAborted(undefined)).toBe(false);
  });
});

describe('subscription', () => {
  it('notifies on fulfill after abort cleanup', async () => {
    const fn = vi.fn();
    subscribeToKey('sub-test', fn);

    const controller = new AbortController();
    fetchWithAbort('sub-test', () => Promise.resolve('val'), controller.signal);
    await delay(10);

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not notify for aborted entries', async () => {
    const fn = vi.fn();
    subscribeToKey('abort-sub', fn);

    const controller = new AbortController();
    fetchWithAbort('abort-sub', () => new Promise(() => {}), controller.signal);
    controller.abort(new AbortError('Cancelled'));
    await delay(10);

    expect(fn).not.toHaveBeenCalled();
  });
});
