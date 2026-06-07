import { describe, it, expect, vi } from 'vitest';
import {
  fetchWithAbort,
  getAbortablePromise,
  readAbortableCache,
  subscribeToAbortableKey,
  clearAbortableCache,
  createAbortableFetcher,
  isAborted,
  AbortError,
} from '../src/abortable';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

beforeEach(() => {
  clearAbortableCache();
});

describe('fetchWithAbort', () => {
  it('stores and returns promise', () => {
    const p = fetchWithAbort('a', () => Promise.resolve('x'));
    expect(p).toBeInstanceOf(Promise);
    expect(getAbortablePromise('a')).toBe(p);
  });

  it('returns cached value on repeat call', async () => {
    const fn = vi.fn(() => Promise.resolve('cached'));
    fetchWithAbort('b', fn);
    await delay(5);
    const p2 = fetchWithAbort('b', fn);
    await expect(p2).resolves.toBe('cached');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('aborts in-progress fetch via signal', async () => {
    const controller = new AbortController();
    const p = fetchWithAbort('slow', () => new Promise(() => {}), controller.signal);

    controller.abort(new AbortError('Cancelled'));
    await delay(5);
    expect(readAbortableCache('slow')).toBeUndefined();
  });

  it('returns aborted promise when signal already aborted', () => {
    const controller = new AbortController();
    controller.abort();
    const p = fetchWithAbort('pre', () => Promise.resolve('x'), controller.signal);
    expect(isAborted((p as any).reason)).toBe(true);
  });

  it('skips re-fetch when pending', () => {
    const fn = vi.fn(() => new Promise(() => {}));
    fetchWithAbort('same', fn);
    fetchWithAbort('same', fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('re-fetches after abort', async () => {
    const controller = new AbortController();
    const fn = vi.fn(() => new Promise(() => {}));
    fetchWithAbort('retry', fn, controller.signal);
    controller.abort(new AbortError('Cancelled'));
    await delay(5);
    fetchWithAbort('retry', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('createAbortableFetcher', () => {
  it('returns promise and abort function', () => {
    const { promise, abort } = createAbortableFetcher('x', () => new Promise(() => {}));
    expect(promise).toBeInstanceOf(Promise);
    expect(typeof abort).toBe('function');
  });

  it('abort clears cache entry', async () => {
    const { abort } = createAbortableFetcher('y', () => new Promise(() => {}));
    abort();
    await delay(5);
    expect(readAbortableCache('y')).toBeUndefined();
  });

  it('timeout aborts fetch', async () => {
    createAbortableFetcher('timeout', () => new Promise(() => {}), 10);
    await delay(30);
    expect(readAbortableCache('timeout')).toBeUndefined();
  });

  it('resolves before timeout', async () => {
    const p = createAbortableFetcher('fast', () => Promise.resolve('ok'), 100);
    await expect(p.promise).resolves.toBe('ok');
  });
});

describe('isAborted', () => {
  it('detects AbortError', () => {
    expect(isAborted(new AbortError())).toBe(true);
  });

  it('returns false for regular errors', () => {
    expect(isAborted(new Error('regular'))).toBe(false);
  });

  it('returns false for non-errors', () => {
    expect(isAborted(undefined)).toBe(false);
    expect(isAborted(null)).toBe(false);
    expect(isAborted('string')).toBe(false);
  });
});

describe('subscription', () => {
  it('notifies on fulfill', async () => {
    const fn = vi.fn();
    subscribeToAbortableKey('sub', fn);
    fetchWithAbort('sub', () => Promise.resolve('val'));
    await delay(5);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not notify for aborted entries', async () => {
    const fn = vi.fn();
    subscribeToAbortableKey('abort-sub', fn);
    const controller = new AbortController();
    fetchWithAbort('abort-sub', () => new Promise(() => {}), controller.signal);
    controller.abort(new AbortError('Cancelled'));
    await delay(5);
    expect(fn).not.toHaveBeenCalled();
  });
});
