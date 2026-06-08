import { describe, it, expect } from 'vitest';
import { createSuspenseBoundary } from '../src/boundary';
import { createThenable } from '@sledge/use';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('suspense stress tests', () => {
  it('100 sequential suspend/resolve cycles', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });

    for (let i = 0; i < 100; i++) {
      let resolve: (v: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      boundary.render(() => { throw thenable; });
      expect(boundary.getStatus()).toBe('fallback');

      resolve!(`value-${i}`);
      await delay(2);

      expect(boundary.getStatus()).toBe('visible');
      boundary.render(() => `value-${i}`);
      expect(boundary.getPrimaryContent()).toBe(`value-${i}`);
    }
  });

  it('1000 thenables with staggered resolution through single boundary', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });

    for (let i = 0; i < 1000; i++) {
      let resolve: (v: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      boundary.render(() => { throw thenable; });
      resolve!(`v${i}`);
      await delay(0);
      boundary.render(() => `v${i}`);
      expect(boundary.getPrimaryContent()).toBe(`v${i}`);
      expect(boundary.getStatus()).toBe('visible');
    }
  }, { timeout: 30000 });

  it('concurrent boundaries (50 instances)', async () => {
    const boundaries = Array.from({ length: 50 }, () =>
      createSuspenseBoundary<string>({ fallback: () => 'loading...' })
    );
    const resolvers: Array<(v: string) => void> = [];

    const thenables = boundaries.map((b, i) => {
      const t = createThenable<string>((r) => { resolvers[i] = r; });
      b.render(() => { throw t; });
      return t;
    });

    for (const b of boundaries) {
      expect(b.getStatus()).toBe('fallback');
    }

    resolvers.forEach((r, i) => r!(`data-${i}`));
    await delay(5);

    boundaries.forEach((b, i) => {
      expect(b.getStatus()).toBe('visible');
      b.render(() => `data-${i}`);
      expect(b.getPrimaryContent()).toBe(`data-${i}`);
    });
  });

  it('mixed interleaved suspend/resolve/reject', async () => {
    const boundaries = Array.from({ length: 20 }, () =>
      createSuspenseBoundary<string>({ fallback: () => 'loading...' })
    );

    const results: string[] = [];

    for (let i = 0; i < boundaries.length; i++) {
      if (i % 3 === 0) {
        let resolve: (v: string) => void;
        const t = createThenable<string>((r) => { resolve = r; });
        boundaries[i].render(() => { throw t; });
        resolve!(`ok-${i}`);
        await delay(1);
        boundaries[i].render(() => `ok-${i}`);
        results.push(boundaries[i].getPrimaryContent()!);
      } else if (i % 3 === 1) {
        let reject: (e: unknown) => void;
        const t = createThenable<string>((_, rej) => { reject = rej; });
        boundaries[i].render(() => { throw t; });
        reject!(new Error(`err-${i}`));
        await delay(1);
        results.push('error');
      } else {
        boundaries[i].render(() => `sync-${i}`);
        results.push(boundaries[i].getPrimaryContent()!);
      }
    }

    for (let i = 0; i < boundaries.length; i++) {
      if (i % 3 === 0) {
        expect(boundaries[i].getStatus()).toBe('visible');
        expect(results[i]).toBe(`ok-${i}`);
      } else if (i % 3 === 1) {
        expect(boundaries[i].getStatus()).toBe('error');
        expect(results[i]).toBe('error');
      } else {
        expect(boundaries[i].getStatus()).toBe('visible');
        expect(results[i]).toBe(`sync-${i}`);
      }
    }
  });

  it('large number of nested boundaries (10 levels)', () => {
    const boundaries = Array.from({ length: 10 }, () =>
      createSuspenseBoundary<string>({ fallback: () => 'L' })
    );
    const deepThenable = createThenable<string>(() => {});

    function renderDeep(level: number): string {
      if (level >= boundaries.length) {
        throw deepThenable;
      }
      const inner = boundaries[level].render(() => renderDeep(level + 1));
      return `[${level}:${inner}]`;
    }

    const result = boundaries[0].render(() => renderDeep(1));

    expect(boundaries[0].getStatus()).toBe('visible');
    for (let i = 0; i < boundaries.length - 1; i++) {
      expect(boundaries[i].getStatus()).toBe('visible');
    }
    expect(boundaries[boundaries.length - 1].getStatus()).toBe('fallback');
    expect(result).toContain('L');
  });
});
