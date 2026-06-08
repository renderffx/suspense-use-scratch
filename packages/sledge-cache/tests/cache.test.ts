import { describe, it, expect, vi } from 'vitest';
import {
  getThenable,
  getResource,
  readCache,
  clearCache,
  updateResource,
  subscribeToKey,
} from '../src/index';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

beforeEach(() => {
  clearCache();
});

describe('getThenable — thenable contract', () => {
  it('returns promise from fetcher', () => {
    const p = getThenable('a', () => Promise.resolve('x'));
    expect(p).toBeInstanceOf(Promise);
  });

  it('returns same promise on repeat calls (singleton)', () => {
    const fn = vi.fn(() => Promise.resolve(42));
    const p1 = getThenable('b', fn);
    const p2 = getThenable('b', fn);
    expect(p1).toBe(p2);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('sets status="pending" on the promise object', () => {
    const p = getThenable('c', () => new Promise(() => {}));
    expect((p as any).status).toBe('pending');
  });

  it('sets status="fulfilled" on promise after resolution', async () => {
    const p = getThenable('d', () => Promise.resolve('done'));
    await delay(0);
    expect((p as any).status).toBe('fulfilled');
    expect((p as any).value).toBe('done');
  });

  it('sets status="rejected" on promise after rejection', async () => {
    const p = getThenable('e', () => Promise.reject(new Error('nope')));
    await delay(0);
    expect((p as any).status).toBe('rejected');
  });

  it('throws on invalid key', () => {
    expect(() => getThenable('', () => Promise.resolve('x'))).toThrow();
    expect(() => getThenable(42 as any, () => Promise.resolve('x'))).toThrow();
  });

  it('throws on non-thenable fetcher return', () => {
    expect(() => getThenable('f', () => 42 as any)).toThrow();
  });
});

describe('getResource — throw-based API', () => {
  it('throws raw promise on cache miss', () => {
    let thrown: unknown;
    try {
      getResource('g', () => new Promise(() => {}));
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Promise);
    expect((thrown as any).status).toBe('pending');
  });

  it('returns value after resolution', async () => {
    try {
      getResource('h', () => Promise.resolve('hello'));
    } catch { /* first call throws promise */ }
    await delay(0);
    expect(getResource('h', () => Promise.resolve('ignored'))).toBe('hello');
  });

  it('throws reason on rejection', async () => {
    try {
      getResource('i', () => Promise.reject(new Error('fail')));
    } catch { /* suspend */ }
    await delay(0);
    expect(() => getResource('i', () => Promise.resolve('x'))).toThrow('fail');
  });

  it('calls fetcher exactly once', async () => {
    const fn = vi.fn(() => Promise.resolve(99));
    try { getResource('j', fn); } catch { /* suspend */ }
    await delay(0);
    expect(getResource('j', fn)).toBe(99);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('readCache — snapshot reader', () => {
  it('returns undefined for missing key', () => {
    expect(readCache('missing')).toBeUndefined();
  });

  it('returns undefined for pending entry', () => {
    getThenable('k', () => new Promise(() => {}));
    expect(readCache('k')).toBeUndefined();
  });

  it('returns value for fulfilled entry', async () => {
    getThenable('l', () => Promise.resolve('val'));
    await delay(0);
    expect(readCache('l')).toBe('val');
  });

  it('returns undefined for rejected entry', async () => {
    getThenable('m', () => Promise.reject(new Error('nope')));
    await delay(0);
    expect(readCache('m')).toBeUndefined();
  });
});

describe('updateResource — push-based mutation', () => {
  it('sets value for subsequent reads', () => {
    updateResource('n', 'pushed');
    expect(readCache('n')).toBe('pushed');
  });

  it('overwrites existing value', async () => {
    getThenable('o', () => Promise.resolve('original'));
    await delay(0);
    updateResource('o', 'updated');
    expect(readCache('o')).toBe('updated');
  });

  it('notifies subscribers of existing key', () => {
    const fn = vi.fn();
    subscribeToKey('p', fn);
    updateResource('p', 'notify');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('notifies subscribers of new key', () => {
    const fn = vi.fn();
    subscribeToKey('q', fn);
    updateResource('q', 'new');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('clearCache', () => {
  it('removes single key', async () => {
    getThenable('r', () => Promise.resolve('val'));
    await delay(0);
    clearCache('r');
    expect(readCache('r')).toBeUndefined();
  });

  it('removes all keys', async () => {
    getThenable('s', () => Promise.resolve('a'));
    getThenable('t', () => Promise.resolve('b'));
    await delay(0);
    clearCache();
    expect(readCache('s')).toBeUndefined();
    expect(readCache('t')).toBeUndefined();
  });

  it('does not affect other keys when removing single key', async () => {
    getThenable('u', () => Promise.resolve('keep'));
    getThenable('v', () => Promise.resolve('remove'));
    await delay(0);
    clearCache('v');
    expect(readCache('u')).toBe('keep');
    expect(readCache('v')).toBeUndefined();
  });
});

describe('subscription', () => {
  it('registers and fires listener', () => {
    const fn = vi.fn();
    subscribeToKey('sub1', fn);
    updateResource('sub1', 'fire');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('unsubscribe stops listener', () => {
    const fn = vi.fn();
    const unsub = subscribeToKey('sub2', fn);
    unsub();
    updateResource('sub2', 'no fire');
    expect(fn).not.toHaveBeenCalled();
  });

  it('multiple listeners for same key', () => {
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    subscribeToKey('sub3', fn1);
    subscribeToKey('sub3', fn2);
    updateResource('sub3', 'both');
    expect(fn1).toHaveBeenCalledTimes(1);
    expect(fn2).toHaveBeenCalledTimes(1);
  });
});
