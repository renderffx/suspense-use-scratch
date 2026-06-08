import { describe, it, expect } from 'vitest';
import { createSuspenseBoundary } from '../src/boundary';
import { createThenable } from '@sledge/use';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('nested Suspense boundaries', () => {
  it('outer boundary catches thenable from inner render', () => {
    const outer = createSuspenseBoundary<string>({
      fallback: () => '<BigSpinner />',
    });
    const thenable = createThenable<string>(() => {});

    const result = outer.render(() => {
      throw thenable;
    });

    expect(result).toBe('<BigSpinner />');
    expect(outer.getStatus()).toBe('fallback');
  });

  it('inner boundary handles its own suspend, outer sees fallback', () => {
    const outer = createSuspenseBoundary<string>({
      fallback: () => '<BigSpinner />',
    });
    const inner = createSuspenseBoundary<string>({
      fallback: () => '<SmallSpinner />',
    });
    const innerThenable = createThenable<string>(() => {});

    const result = outer.render(() => {
      const innerResult = inner.render(() => {
        throw innerThenable;
      });
      return `outer:${innerResult}`;
    });

    expect(result).toBe('outer:<SmallSpinner />');
    expect(outer.getStatus()).toBe('visible');
    expect(inner.getStatus()).toBe('fallback');
  });

  it('outer catches when both inner and outer throw', () => {
    const outer = createSuspenseBoundary<string>({
      fallback: () => '<BigSpinner />',
    });
    const inner = createSuspenseBoundary<string>({
      fallback: () => '<SmallSpinner />',
    });
    const innerThenable = createThenable<string>(() => {});
    const outerThenable = createThenable<string>(() => {});

    const result = outer.render(() => {
      inner.render(() => { throw innerThenable; });
      throw outerThenable;
    });

    expect(result).toBe('<BigSpinner />');
    expect(outer.getStatus()).toBe('fallback');
    expect(inner.getStatus()).toBe('fallback');
  });

  it('inner resolves independently of outer', async () => {
    const outer = createSuspenseBoundary<string>({
      fallback: () => '<BigSpinner />',
    });
    const inner = createSuspenseBoundary<string>({
      fallback: () => '<SmallSpinner />',
    });

    let resolveInner: (v: string) => void;
    const innerThenable = createThenable<string>((r) => { resolveInner = r; });

    outer.render(() => {
      const innerResult = inner.render(() => { throw innerThenable; });
      return `outer:${innerResult}`;
    });

    expect(inner.getStatus()).toBe('fallback');
    expect(outer.getStatus()).toBe('visible');

    resolveInner!('resolved');
    await delay(5);

    expect(inner.getStatus()).toBe('visible');
    const innerResult = inner.render(() => 'resolved');
    expect(innerResult).toBe('resolved');
  });

  it('deeply nested boundaries (3 levels)', () => {
    const b1 = createSuspenseBoundary<string>({ fallback: () => 'L1' });
    const b2 = createSuspenseBoundary<string>({ fallback: () => 'L2' });
    const b3 = createSuspenseBoundary<string>({ fallback: () => 'L3' });
    const t3 = createThenable<string>(() => {});

    const r1 = b1.render(() => {
      const r2 = b2.render(() => {
        const r3 = b3.render(() => { throw t3; });
        return `b2:${r3}`;
      });
      return `b1:${r2}`;
    });

    expect(r1).toBe('b1:b2:L3');
    expect(b1.getStatus()).toBe('visible');
    expect(b2.getStatus()).toBe('visible');
    expect(b3.getStatus()).toBe('fallback');
  });

  it('inner error does not affect outer boundary', () => {
    const outer = createSuspenseBoundary<string>({
      fallback: () => '<BigSpinner />',
    });
    const inner = createSuspenseBoundary<string>({
      fallback: () => '<SmallSpinner />',
    });

    outer.render(() => {
      try {
        inner.render(() => { throw new Error('inner fail'); });
      } catch {
        return 'caught';
      }
      return 'outer content';
    });

    expect(outer.getStatus()).toBe('visible');
  });
});
