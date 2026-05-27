import { describe, it, expect } from 'vitest';
import { use, useSafely, createThenable } from '../../src/learn/01-use-from-scratch';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('use() from scratch', () => {
  describe('contract: fulfilled', () => {
    it('returns value when thenable is already fulfilled', () => {
      const thenable = createThenable<string>((resolve) => {
        resolve('hello');
      });
      expect(use(thenable)).toBe('hello');
    });

    it('returns value on subsequent calls', () => {
      const thenable = createThenable<number>((resolve) => {
        resolve(42);
      });
      use(thenable);
      expect(use(thenable)).toBe(42);
      expect(use(thenable)).toBe(42);
    });

    it('fulfills asynchronously then returns', async () => {
      const thenable = createThenable<string>((resolve) => {
        setTimeout(() => resolve('async'), 10);
      });

      try { use(thenable); } catch { /* suspend */ }
      expect(thenable.status).toBe('pending');

      await delay(20);
      expect(thenable.status).toBe('fulfilled');
      expect(use(thenable)).toBe('async');
    });
  });

  describe('contract: rejected', () => {
    it('throws reason when thenable is already rejected', () => {
      const thenable = createThenable((_resolve, reject) => {
        reject(new Error('boom'));
      });
      expect(() => use(thenable)).toThrow('boom');
    });

    it('throws on every call', () => {
      const thenable = createThenable((_resolve, reject) => {
        reject(new Error('fail'));
      });
      expect(() => use(thenable)).toThrow('fail');
      expect(() => use(thenable)).toThrow('fail');
    });

    it('rejects asynchronously then throws', async () => {
      const thenable = createThenable((_resolve, reject) => {
        setTimeout(() => reject(new Error('delayed')), 10);
      });

      try { use(thenable); } catch { /* suspend */ }
      expect(thenable.status).toBe('pending');

      await delay(20);
      expect(thenable.status).toBe('rejected');
      expect(() => use(thenable)).toThrow('delayed');
    });
  });

  describe('contract: pending (Suspense)', () => {
    it('throws the thenable itself when pending', () => {
      const thenable = createThenable<string>(() => {
        /* never resolves */
      });
      expect(() => use(thenable)).toThrow();
    });

    it('throws on every call while pending', () => {
      const thenable = createThenable(() => { /* never */ });
      let thrown: unknown;
      try { use(thenable); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);

      let thrown2: unknown;
      try { use(thenable); } catch (e) { thrown2 = e; }
      expect(thrown2).toBe(thenable);
    });

    it('first encounter attaches handlers then throws', () => {
      const thenable: any = {
        then: (onFulfilled: any, onRejected: any) => {
          thenable._fulfill = onFulfilled;
          thenable._reject = onRejected;
        },
      };

      let thrown: unknown;
      try { use(thenable); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);
      expect(thenable.status).toBe('pending');
      expect(typeof thenable._fulfill).toBe('function');
      expect(typeof thenable._reject).toBe('function');
    });

    it('first encounter → resolve → subsequent call returns', () => {
      const thenable: any = {
        then: (onFulfilled: any) => {
          thenable._fulfill = onFulfilled;
        },
      };

      let thrown: unknown;
      try { use(thenable); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);
      thenable._fulfill('works');
      expect(use(thenable)).toBe('works');
    });

    it('first encounter → reject → subsequent call throws', () => {
      const thenable: any = {
        then: (_onFulfilled: any, onRejected: any) => {
          thenable._reject = onRejected;
        },
      };

      let thrown: unknown;
      try { use(thenable); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);
      thenable._reject(new Error('nope'));
      expect(() => use(thenable)).toThrow('nope');
    });
  });

  describe('contract: edge cases', () => {
    it('use() throws the raw value on rejection (no normalization)', () => {
      const thenable = createThenable((_resolve, reject) => {
        reject(undefined);
      });
      expect(() => use(thenable)).toThrow();
    });
  });
});

describe('useSafely() - normalized errors', () => {
  it('normalizes undefined rejection to Error', () => {
    const thenable = createThenable((_resolve, reject) => {
      reject(undefined);
    });
    expect(() => useSafely(thenable)).toThrow('undefined');
  });

  it('normalizes string rejection to Error', () => {
    const thenable = createThenable((_resolve, reject) => {
      reject('raw string');
    });
    expect(() => useSafely(thenable)).toThrow('raw string');
  });

  it('normalizes null rejection to Error', () => {
    const thenable = createThenable((_resolve, reject) => {
      reject(null);
    });
    expect(() => useSafely(thenable)).toThrow('null');
  });

  it('passes Error rejection through unchanged', () => {
    const err = new Error('original');
    const thenable = createThenable((_resolve, reject) => {
      reject(err);
    });
    expect(() => useSafely(thenable)).toThrow('original');
  });
});

describe('createThenable()', () => {
  it('creates a thenable object with then function', () => {
    const t = createThenable<string>((r) => r('x'));
    expect(t).toHaveProperty('then');
    expect(typeof t.then).toBe('function');
  });

  it('calls resolve synchronously', () => {
    const t = createThenable<number>((r) => r(1));
    expect(t.status).toBe('fulfilled');
    expect(t.value).toBe(1);
  });

  it('calls reject synchronously', () => {
    const t = createThenable((_r, rej) => rej(new Error('no')));
    expect(t.status).toBe('rejected');
    expect(t.reason).toBeInstanceOf(Error);
  });

  it('ignores duplicate resolve/reject', () => {
    const t = createThenable<number>((r) => {
      r(1);
      r(2);
    });
    expect(t.value).toBe(1);
  });

  it('ignores resolve after reject', () => {
    const t = createThenable((r, rej) => {
      rej(new Error('first'));
      r(1);
    });
    expect(t.status).toBe('rejected');
  });
});
