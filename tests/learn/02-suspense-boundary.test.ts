import { describe, it, expect, vi } from 'vitest';
import { createThenable, use } from '../../src/learn/01-use-from-scratch';
import {
  createSuspenseBoundary,
  renderWithSuspense,
  waitForBoundary,
  createAsyncRenderer,
} from '../../src/learn/02-suspense-boundary';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('SuspenseBoundary', () => {
  describe('happy path', () => {
    it('returns rendered value when no suspension', () => {
      const boundary = createSuspenseBoundary();
      const result = boundary.render(() => 'hello');
      expect(result).toBe('hello');
      expect(boundary.status()).toBe('ready');
    });

    it('throws the thenable when render suspends', () => {
      const boundary = createSuspenseBoundary();
      const thenable = createThenable<string>(() => { /* never */ });

      let thrown: unknown;
      try { boundary.render(() => use(thenable)); } catch (e) { thrown = e; }
      expect(thrown).toBe(thenable);
      expect(boundary.status()).toBe('loading');
    });

    it('renders after thenable resolves', async () => {
      const boundary = createSuspenseBoundary();
      let resolve: (value: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      expect(() => boundary.render(() => use(thenable))).toThrow();
      expect(boundary.status()).toBe('loading');

      resolve!('data!');
      await delay(10);

      expect(boundary.status()).toBe('ready');
      const result = boundary.render(() => use(thenable));
      expect(result).toBe('data!');
    });
  });

  describe('error handling', () => {
    it('throws non-thenable errors immediately', () => {
      const boundary = createSuspenseBoundary();
      expect(() => boundary.render(() => { throw new Error('boom'); })).toThrow('boom');
      expect(boundary.status()).toBe('error');
      expect(boundary.error()).toBeInstanceOf(Error);
    });

    it('transitions to error state on thenable rejection', async () => {
      const boundary = createSuspenseBoundary();
      let reject: (reason: unknown) => void;
      const thenable = createThenable<string>((_, rej) => { reject = rej; });

      expect(() => boundary.render(() => use(thenable))).toThrow();
      expect(boundary.status()).toBe('loading');

      reject!(new Error('fail'));
      await delay(10);

      expect(boundary.status()).toBe('error');
      expect(() => boundary.render(() => 'x')).toThrow('fail');
    });

    it('resets from error state', () => {
      const boundary = createSuspenseBoundary();
      expect(() => boundary.render(() => { throw new Error('tmp'); })).toThrow('tmp');
      expect(boundary.status()).toBe('error');

      boundary.reset();
      expect(boundary.status()).toBe('initial');
      expect(boundary.render(() => 'ok')).toBe('ok');
    });

    it('ignores stale thenable resolution after newer render', async () => {
      const boundary = createSuspenseBoundary();
      let resolve1: (v: string) => void;
      const t1 = createThenable<string>((r) => { resolve1 = r; });

      expect(() => boundary.render(() => use(t1))).toThrow();
      boundary.reset();

      resolve1!('stale');
      await delay(10);

      expect(boundary.status()).toBe('initial');
    });
  });

  describe('renderWithSuspense helper', () => {
    it('returns value on successful render', () => {
      const boundary = createSuspenseBoundary();
      const result = renderWithSuspense(boundary, () => 42);
      expect(result).toBe(42);
    });

    it('calls onFallback when suspending', () => {
      const boundary = createSuspenseBoundary();
      const fallback = vi.fn();
      const thenable = createThenable<string>(() => { /* never */ });

      expect(() => renderWithSuspense(boundary, () => use(thenable), fallback)).toThrow();
      expect(fallback).toHaveBeenCalledOnce();
    });

    it('calls onError on non-thenable throw', () => {
      const boundary = createSuspenseBoundary();
      const onError = vi.fn();

      renderWithSuspense(
        boundary,
        () => { throw new Error('nope'); },
        undefined,
        onError,
      );

      expect(onError).toHaveBeenCalledWith(expect.any(Error));
    });

    it('throws the thenable for caller to handle (Suspense propagation)', () => {
      const boundary = createSuspenseBoundary();
      const thenable = createThenable<string>(() => {});

      expect(() => {
        renderWithSuspense(boundary, () => use(thenable));
      }).toThrow();
    });
  });

  describe('waitForBoundary', () => {
    it('resolves immediately when already ready', async () => {
      const boundary = createSuspenseBoundary();
      boundary.render(() => 'x');
      await expect(waitForBoundary(boundary)).resolves.toBeUndefined();
    });

    it('resolves after thenable resolves', async () => {
      const boundary = createSuspenseBoundary();
      let resolve: (v: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      expect(() => boundary.render(() => use(thenable))).toThrow();

      const waiter = waitForBoundary(boundary);
      resolve!('done');
      await expect(waiter).resolves.toBeUndefined();
      expect(boundary.status()).toBe('ready');
    });

    it('resolves after thenable rejects', async () => {
      const boundary = createSuspenseBoundary();
      let reject: (v: unknown) => void;
      const thenable = createThenable<string>((_, rej) => { reject = rej; });

      expect(() => boundary.render(() => use(thenable))).toThrow();

      const waiter = waitForBoundary(boundary);
      reject!(new Error('fail'));
      await expect(waiter).resolves.toBeUndefined();
      expect(boundary.status()).toBe('error');
    });
  });

  describe('render count tracking', () => {
    it('counts renders across retries', () => {
      const renderer = createAsyncRenderer();
      expect(renderer('a', 'hello')).toBe('a:hello:1');
      expect(renderer('a', 'world')).toBe('a:world:2');
      expect(renderer.getCount()).toBe(2);
    });

    it('resets render counter', () => {
      const renderer = createAsyncRenderer();
      renderer('x', 'y');
      renderer.reset();
      expect(renderer.getCount()).toBe(0);
    });
  });

  describe('Fiber retry simulation', () => {
    it('re-renders after thenable resolution (Fiber retry lifecycle)', async () => {
      const boundary = createSuspenseBoundary();
      const renderer = createAsyncRenderer();
      let resolve: (v: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      const renderFn = () => {
        const value = use(thenable);
        return renderer('key', value);
      };

      expect(() => boundary.render(renderFn)).toThrow();
      expect(renderer.getCount()).toBe(0);

      resolve!('val');
      await delay(10);

      const result = boundary.render(renderFn);
      expect(result).toBe('key:val:1');
      expect(boundary.status()).toBe('ready');
    });

    it('supports multiple sequential suspend/resolve cycles', async () => {
      const boundary = createSuspenseBoundary();
      let resolve1: (v: string) => void;
      const t1 = createThenable<string>((r) => { resolve1 = r; });

      let resolve2: (v: string) => void;
      const t2 = createThenable<string>((r) => { resolve2 = r; });

      expect(() => boundary.render(() => use(t1))).toThrow();
      resolve1!('first');
      await delay(10);
      expect(boundary.render(() => use(t1))).toBe('first');

      expect(() => boundary.render(() => use(t2))).toThrow();
      resolve2!('second');
      await delay(10);
      expect(boundary.render(() => use(t2))).toBe('second');
    });
  });
});
