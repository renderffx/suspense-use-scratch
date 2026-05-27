import { describe, it, expect, vi } from 'vitest';
import {
  getResource,
  getThenable,
  updateResource,
  readCache,
  subscribeToKey,
  clearCache,
} from '../src/lib/sledge-cache';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

beforeEach(() => {
  clearCache();
});

describe('getResource', () => {
  it('throws the raw promise on first call', () => {
    try {
      getResource('test', () => Promise.resolve('data'));
      expect.unreachable('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(Promise);
      expect((e as Promise<string>).then).toBeTypeOf('function');
    }
  });

  it('returns value after resolution', async () => {
    try {
      getResource('test2', () => Promise.resolve('hello'));
    } catch { /* suspend */ }
    await delay(10);
    expect(getResource('test2', () => Promise.resolve('ignored'))).toBe('hello');
  });

  it('throws reason after rejection', async () => {
    try {
      getResource('test3', () => Promise.reject(new Error('boom')));
    } catch { /* suspend */ }
    await delay(10);
    expect(() => getResource('test3', () => Promise.resolve('x'))).toThrow('boom');
  });

  it('calls fetcher exactly once per key', async () => {
    const fn = vi.fn(() => Promise.resolve('once'));
    try { getResource('once-key', fn); } catch { /* suspend */ }
    try { getResource('once-key', fn); } catch { /* suspend */ }
    expect(fn).toHaveBeenCalledTimes(1);
    await delay(10);
    expect(getResource('once-key', fn)).toBe('once');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('validates key at runtime', () => {
    expect(() => getResource('', () => Promise.resolve(1))).toThrow('SledgeCache');
    expect(() => getResource(1 as unknown as string, () => Promise.resolve(1))).toThrow('SledgeCache');
  });

  it('validates fetcher returns thenable', () => {
    expect(() => getResource('bad-fetcher', () => 42 as unknown as Promise<number>)).toThrow('thenable');
  });
});

describe('getThenable', () => {
  it('returns promise without throwing', () => {
    const p = getThenable('t1', () => Promise.resolve(42));
    expect(p).toBeInstanceOf(Promise);
    expect((p as unknown as Record<string, unknown>).status).toBe('pending');
  });

  it('returns same thenable on repeat call', () => {
    const p1 = getThenable('same', () => Promise.resolve(1));
    const p2 = getThenable('same', () => Promise.resolve(2));
    expect(p1).toBe(p2);
  });

  it('attaches status/fulfilled on resolution', async () => {
    const p = getThenable('status-test', () => Promise.resolve('ok'));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).status).toBe('fulfilled');
    expect((p as unknown as Record<string, unknown>).value).toBe('ok');
  });

  it('attaches status/rejected on rejection', async () => {
    const p = getThenable('reject-test', () => Promise.reject(new Error('fail')));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).status).toBe('rejected');
    expect((p as unknown as Record<string, unknown>).reason).toBeInstanceOf(Error);
  });

  it('validates key at runtime', () => {
    expect(() => getThenable('', () => Promise.resolve(1))).toThrow('SledgeCache');
  });
});

describe('updateResource', () => {
  it('sets value for subsequent reads', () => {
    updateResource('live', { count: 1 });
    expect(readCache('live')).toEqual({ count: 1 });
  });

  it('overwrites existing value', () => {
    updateResource('live', { count: 1 });
    updateResource('live', { count: 2 });
    expect(readCache('live')).toEqual({ count: 2 });
  });

  it('notifies subscribers', () => {
    const listener = vi.fn();
    const unsub = subscribeToKey('notify-test', listener);
    updateResource('notify-test', 'a');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith();
    unsub();
  });

  it('does not notify unsubscribed listeners', () => {
    const listener = vi.fn();
    const unsub = subscribeToKey('no-notify', listener);
    unsub();
    updateResource('no-notify', 'x');
    expect(listener).not.toHaveBeenCalled();
  });

  it('overrides pending entry from getResource', async () => {
    try { getResource('override', () => new Promise(() => {})); } catch { /* suspend */ }
    updateResource('override', 'immediate');
    expect(readCache('override')).toBe('immediate');
  });

  it('validates key at runtime', () => {
    expect(() => updateResource('', 1)).toThrow('SledgeCache');
  });
});

describe('readCache', () => {
  it('returns undefined for missing key', () => {
    expect(readCache('nonexistent')).toBeUndefined();
  });

  it('returns undefined for pending entry', () => {
    try { getResource('pending-key', () => new Promise(() => {})); } catch { /* suspend */ }
    expect(readCache('pending-key')).toBeUndefined();
  });

  it('returns value for fulfilled entry', async () => {
    try { getResource('fulfilled-key', () => Promise.resolve(42)); } catch { /* suspend */ }
    await delay(10);
    expect(readCache('fulfilled-key')).toBe(42);
  });

  it('returns undefined for rejected entry', async () => {
    try { getResource('rejected-key', () => Promise.reject(new Error('nope'))); } catch { /* suspend */ }
    await delay(10);
    expect(readCache('rejected-key')).toBeUndefined();
  });
});

describe('subscribeToKey', () => {
  it('returns unsubscribe function', () => {
    const unsub = subscribeToKey('unsub-test', () => {});
    expect(unsub).toBeTypeOf('function');
  });

  it('unsubscribe is idempotent', () => {
    const fn = vi.fn();
    const unsub = subscribeToKey('idempotent', fn);
    unsub();
    unsub();
    updateResource('idempotent', 'x');
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('error normalization', () => {
  it('normalizes string rejection to Error via getThenable', async () => {
    const p = getThenable('str-reject', () => Promise.reject('oops'));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).status).toBe('rejected');
    expect((p as unknown as Record<string, unknown>).reason).toBeInstanceOf(Error);
    expect(((p as unknown as Record<string, unknown>).reason as Error).message).toBe('oops');
  });

  it('normalizes undefined rejection to Error via getThenable', async () => {
    const p = getThenable('undef-reject', () => Promise.reject(undefined));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).status).toBe('rejected');
    expect((p as unknown as Record<string, unknown>).reason).toBeInstanceOf(Error);
  });

  it('normalizes null rejection to Error via getThenable', async () => {
    const p = getThenable('null-reject', () => Promise.reject(null));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).status).toBe('rejected');
    expect((p as unknown as Record<string, unknown>).reason).toBeInstanceOf(Error);
  });

  it('passes Error rejection through unchanged via getThenable', async () => {
    const err = new Error('original');
    const p = getThenable('err-reject', () => Promise.reject(err));
    await delay(10);
    expect((p as unknown as Record<string, unknown>).reason).toBe(err);
  });

  it('getResource throws Error after non-Error rejection', async () => {
    try { getResource('throw-undef', () => Promise.reject(undefined)); } catch { /* suspend */ }
    await delay(10);
    expect(() => getResource('throw-undef', () => Promise.resolve('x'))).toThrow();
  });

  it('getResource still throws original Error after Error rejection', async () => {
    const err = new Error('custom');
    try { getResource('throw-err', () => Promise.reject(err)); } catch { /* suspend */ }
    await delay(10);
    expect(() => getResource('throw-err', () => Promise.resolve('x'))).toThrow('custom');
  });
});

describe('clearCache', () => {
  it('removes entry for a specific key', () => {
    updateResource('clear-a', 1);
    updateResource('clear-b', 2);
    clearCache('clear-a');
    expect(readCache('clear-a')).toBeUndefined();
    expect(readCache('clear-b')).toBe(2);
  });

  it('clears all entries when no key given', () => {
    updateResource('x', 1);
    updateResource('y', 2);
    clearCache();
    expect(readCache('x')).toBeUndefined();
    expect(readCache('y')).toBeUndefined();
  });

  it('removes listeners for cleared key', () => {
    const fn = vi.fn();
    subscribeToKey('clear-listeners', fn);
    clearCache('clear-listeners');
    updateResource('clear-listeners', 'x');
    expect(fn).not.toHaveBeenCalled();
  });
});
