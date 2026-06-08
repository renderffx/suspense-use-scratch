import { describe, it, expect } from 'vitest';
import { use, createThenable } from '../src/index';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('stress tests', () => {
  it('1000 thenables with staggered resolution', async () => {
    const count = 1000;
    const thenables = Array.from({ length: count }, (_, i) => {
      return createThenable<number>((resolve) => {
        setTimeout(() => resolve(i), 1 + (i % 5));
      });
    });

    for (let i = 0; i < count; i++) {
      expect(() => use(thenables[i])).toThrow();
    }

    await delay(20);

    for (let i = 0; i < count; i++) {
      expect(use(thenables[i])).toBe(i);
    }
  });

  it('10k sequential use() calls on same fulfilled thenable (no GC pressure)', () => {
    const thenable = createThenable<number>((resolve) => resolve(42));
    for (let i = 0; i < 10000; i++) {
      expect(use(thenable)).toBe(42);
    }
  });

  it('repeated throw/catch cycles with fresh thenables', () => {
    for (let i = 0; i < 500; i++) {
      const t = createThenable<string>(() => {});
      for (let j = 0; j < 5; j++) {
        let thrown: unknown;
        try { use(t); } catch (e) { thrown = e; }
        expect(thrown).toBe(t);
      }
    }
  });

  it('alternating fulfill/reject thenables', () => {
    for (let i = 0; i < 100; i++) {
      if (i % 2 === 0) {
        const t = createThenable<number>((r) => r(i));
        expect(use(t)).toBe(i);
      } else {
        const t = createThenable((_, rej) => rej(new Error(String(i))));
        expect(() => use(t)).toThrow(String(i));
      }
    }
  });

  it('interleaved async resolutions with no timing guarantees', async () => {
    const N = 50;
    const results: number[] = [];

    const thenables = Array.from({ length: N }, (_, i) => {
      return createThenable<number>((resolve) => {
        setTimeout(() => resolve(i), Math.floor(Math.random() * 20));
      });
    });

    for (const t of thenables) {
      expect(() => use(t)).toThrow();
    }

    await delay(100);

    for (const t of thenables) {
      results.push(use(t));
    }

    expect(results).toHaveLength(N);
    expect(results.sort((a, b) => a - b)).toEqual(Array.from({ length: N }, (_, i) => i));
  });
});
