import { describe, it, expect } from 'vitest';
import { use, useSafely, createThenable } from '../src/index';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('use() — contract: fulfilled', () => {
  it('returns value when thenable is already fulfilled', () => {
    const thenable = createThenable<string>((resolve) => resolve('hello'));
    expect(use(thenable)).toBe('hello');
  });

  it('returns value on multiple sequential calls', () => {
    const thenable = createThenable<number>((resolve) => resolve(42));
    expect(use(thenable)).toBe(42);
    expect(use(thenable)).toBe(42);
    expect(use(thenable)).toBe(42);
  });

  it('returns fulfilled value from async resolution', async () => {
    const thenable = createThenable<string>((resolve) => {
      setTimeout(() => resolve('async'), 5);
    });

    expect(() => use(thenable)).toThrow();
    expect(thenable.status).toBe('pending');

    await delay(15);
    expect(thenable.status).toBe('fulfilled');
    expect(use(thenable)).toBe('async');
  });

  it('returns complex object types', () => {
    const obj = { a: 1, b: [2, 3], c: { nested: true } };
    const thenable = createThenable<typeof obj>((resolve) => resolve(obj));
    const result = use(thenable);
    expect(result).toEqual(obj);
    expect(result).toBe(obj);
  });

  it('returns undefined when resolved with undefined', () => {
    const thenable = createThenable<undefined>((resolve) => resolve(undefined));
    expect(use(thenable)).toBeUndefined();
  });

  it('returns null when resolved with null', () => {
    const thenable = createThenable<null>((resolve) => resolve(null));
    expect(use(thenable)).toBeNull();
  });
});

describe('use() — contract: rejected', () => {
  it('throws reason when thenable is already rejected', () => {
    const err = new Error('boom');
    const thenable = createThenable((_, reject) => reject(err));
    expect(() => use(thenable)).toThrow('boom');
  });

  it('throws the exact error object (not a wrapper)', () => {
    const err = new Error('exact');
    const thenable = createThenable((_, reject) => reject(err));
    let thrown: unknown;
    try { use(thenable); } catch (e) { thrown = e; }
    expect(thrown).toBe(err);
  });

  it('throws on every call when rejected', () => {
    const err = new Error('fail');
    const thenable = createThenable((_, reject) => reject(err));
    expect(() => use(thenable)).toThrow('fail');
    expect(() => use(thenable)).toThrow('fail');
  });

  it('rejects asynchronously then throws', async () => {
    const err = new Error('delayed');
    const thenable = createThenable((_, reject) => {
      setTimeout(() => reject(err), 5);
    });

    expect(() => use(thenable)).toThrow();
    expect(thenable.status).toBe('pending');

    await delay(15);
    expect(thenable.status).toBe('rejected');
    expect(() => use(thenable)).toThrow('delayed');
  });

  it('raw use() throws undefined rejection as-is', () => {
    const thenable = createThenable((_, reject) => reject(undefined));
    expect(() => use(thenable)).toThrow();
  });

  it('raw use() throws null rejection as-is', () => {
    const thenable = createThenable((_, reject) => reject(null));
    expect(() => use(thenable)).toThrow();
  });

  it('raw use() throws string rejection as-is', () => {
    const thenable = createThenable((_, reject) => reject('string error'));
    expect(() => use(thenable)).toThrow('string error');
  });
});

describe('use() — contract: pending (Suspense)', () => {
  it('throws the thenable itself when pending', () => {
    const thenable = createThenable<string>(() => {});
    expect(() => use(thenable)).toThrow();
  });

  it('thrown value IS the thenable (referential identity)', () => {
    const thenable = createThenable<string>(() => {});
    let thrown: unknown;
    try { use(thenable); } catch (e) { thrown = e; }
    expect(thrown).toBe(thenable);
  });

  it('throws on every call while still pending', () => {
    const thenable = createThenable(() => {});
    for (let i = 0; i < 10; i++) {
      let thrown: unknown;
      try { use(thenable); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);
    }
  });

  it('thenable has .then function (duck type check for throwException)', () => {
    const thenable = createThenable<string>(() => {});
    let thrown: unknown;
    try { use(thenable); } catch (e) { thrown = e; }
    expect(thrown).toHaveProperty('then');
    expect(typeof (thrown as any).then).toBe('function');
  });
});

describe('use() — first encounter handler attachment', () => {
  it('attaches status="pending" on first encounter of bare thenable', () => {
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

  it('first encounter → resolve → subsequent call returns value', () => {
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

  it('handlers are only attached once (status is already "pending")', () => {
    const thenable = createThenable<string>(() => {});
    expect(() => use(thenable)).toThrow();

    const thenSpy = thenable.then;
    expect(() => use(thenable)).toThrow();
    expect(thenable.then).toBe(thenSpy);
  });
});

describe('use() — edge cases and invariants', () => {
  it('returns value if status is set even without .then (trusts contract)', () => {
    const fake: any = { status: 'fulfilled', value: 42 };
    expect(use(fake)).toBe(42);
  });

  it('throws itself if status is set to pending without .then (trusts contract)', () => {
    const fake: any = { status: 'pending' };
    let thrown: unknown;
    try { use(fake); } catch (e) { thrown = e; }
    expect(thrown).toBe(fake);
  });

  it('thenable resolved synchronously in executor works', () => {
    const thenable = createThenable<number>((resolve) => resolve(99));
    expect(use(thenable)).toBe(99);
  });

  it('thenable rejected synchronously in executor works', () => {
    const thenable = createThenable((_, reject) => reject(new Error('sync')));
    expect(() => use(thenable)).toThrow('sync');
  });

  it('ignores late resolve after already fulfilled', () => {
    const thenable = createThenable<number>((resolve) => {
      resolve(1);
      resolve(2);
    });
    expect(use(thenable)).toBe(1);
  });

  it('ignores resolve after reject', () => {
    const thenable = createThenable((resolve, reject) => {
      reject(new Error('fail'));
      resolve(42);
    });
    expect(() => use(thenable)).toThrow('fail');
  });
});

describe('useSafely() — normalized errors', () => {
  it('normalizes undefined rejection to Error', () => {
    const thenable = createThenable((_, reject) => reject(undefined));
    expect(() => useSafely(thenable)).toThrow('undefined');
  });

  it('normalizes null rejection to Error', () => {
    const thenable = createThenable((_, reject) => reject(null));
    expect(() => useSafely(thenable)).toThrow('null');
  });

  it('normalizes string rejection to Error', () => {
    const thenable = createThenable((_, reject) => reject('raw string'));
    expect(() => useSafely(thenable)).toThrow('raw string');
  });

  it('normalizes number rejection to Error', () => {
    const thenable = createThenable((_, reject) => reject(42));
    expect(() => useSafely(thenable)).toThrow('42');
  });

  it('normalizes object rejection to Error', () => {
    const obj = { code: 500 };
    const thenable = createThenable((_, reject) => reject(obj));
    expect(() => useSafely(thenable)).toThrow('[object Object]');
  });

  it('passes Error rejection through unchanged', () => {
    const err = new Error('original');
    const thenable = createThenable((_, reject) => reject(err));
    expect(() => useSafely(thenable)).toThrow('original');
  });

  it('normalizes async undefined rejection', async () => {
    const thenable = createThenable((_, reject) => {
      setTimeout(() => reject(undefined), 5);
    });

    try { useSafely(thenable); } catch { /* suspend */ }
    await delay(15);
    expect(() => useSafely(thenable)).toThrow('undefined');
  });
});

describe('use() — Fiber retry simulation', () => {
  it('simulates full suspend → resolve → retry lifecycle', async () => {
    const thenable = createThenable<string>((resolve) => {
      setTimeout(() => resolve('retry-value'), 5);
    });

    expect(() => use(thenable)).toThrow();
    expect(thenable.status).toBe('pending');

    await delay(15);
    expect(thenable.status).toBe('fulfilled');
    expect(use(thenable)).toBe('retry-value');
  });

  it('survives 100 sequential suspend/resolve cycles', async () => {
    for (let i = 0; i < 100; i++) {
      const thenable = createThenable<number>((resolve) => {
        setTimeout(() => resolve(i), 1);
      });

      expect(() => use(thenable)).toThrow();
      await delay(5);
      expect(use(thenable)).toBe(i);
    }
  });
});

describe('createThenable() — constructor contract', () => {
  it('creates object with then function', () => {
    const t = createThenable<string>((r) => r('x'));
    expect(t).toHaveProperty('then');
    expect(typeof t.then).toBe('function');
  });

  it('synchronous resolve sets fulfilled status', () => {
    const t = createThenable<number>((r) => r(1));
    expect(t.status).toBe('fulfilled');
    expect(t.value).toBe(1);
  });

  it('synchronous reject sets rejected status', () => {
    const t = createThenable((_r, rej) => rej(new Error('no')));
    expect(t.status).toBe('rejected');
    expect(t.reason).toBeInstanceOf(Error);
  });

  it('pending thenable has no status', () => {
    const t = createThenable<string>(() => {});
    expect(t.status).toBeUndefined();
  });

  it('then callback fires synchronously for fulfilled thenable', () => {
    const t = createThenable<number>((r) => r(42));
    let result = 0;
    t.then((v) => { result = v; }, () => {});
    expect(result).toBe(42);
  });

  it('then callback fires synchronously for rejected thenable', () => {
    const t = createThenable((_r, rej) => rej(new Error('nope')));
    let result: unknown = null;
    t.then(() => {}, (e) => { result = e; });
    expect(result).toBeInstanceOf(Error);
  });
});
