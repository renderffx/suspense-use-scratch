import { describe, it, expect, vi } from 'vitest';
import { createSuspenseBoundary, createRootSuspenseSystem, isThenable } from '../src/boundary';
import { createThenable } from '@sledge/use';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('SuspenseBoundary — basic contract', () => {
  it('returns value when render succeeds', () => {
    const boundary = createSuspenseBoundary<string>();
    expect(boundary.render(() => 'hello')).toBe('hello');
    expect(boundary.getStatus()).toBe('visible');
  });

  it('enters fallback state on thenable throw', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    const thenable = createThenable<string>(() => {});

    const result = boundary.render(() => {
      throw thenable;
    });

    expect(result).toBe('loading...');
    expect(boundary.getStatus()).toBe('fallback');
  });

  it('returns to visible after thenable resolves', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    let resolve: (v: string) => void;
    const thenable = createThenable<string>((r) => { resolve = r; });

    boundary.render(() => { throw thenable; });
    expect(boundary.getStatus()).toBe('fallback');

    resolve!('data');
    await delay(5);

    expect(boundary.getStatus()).toBe('visible');
    const result = boundary.render(() => 'data');
    expect(result).toBe('data');
  });

  it('provides offscreen content during fallback', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });

    boundary.render(() => 'initial content');

    const thenable = createThenable<string>(() => {});
    boundary.render(() => { throw thenable; });

    expect(boundary.getStatus()).toBe('fallback');
    expect(boundary.getOffscreenContent()).toBe('initial content');
    expect(boundary.getPrimaryContent()).toBe('initial content');
  });

  it('supports rendering without fallback (raw thenable throw)', () => {
    const boundary = createSuspenseBoundary<string>();
    const thenable = createThenable<string>(() => {});

    let thrown: unknown;
    try { boundary.render(() => { throw thenable; }); } catch (e) { thrown = e; }
    expect(thrown).toBe(thenable);
    expect(boundary.getStatus()).toBe('fallback');
  });

  it('enters error state on thenable rejection', async () => {
    const onError = vi.fn();
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
      onError,
    });
    let reject: (r: unknown) => void;
    const thenable = createThenable<string>((_, rej) => { reject = rej; });

    boundary.render(() => { throw thenable; });
    expect(boundary.getStatus()).toBe('fallback');

    reject!(new Error('fail'));
    await delay(5);

    expect(boundary.getStatus()).toBe('error');
    expect(() => boundary.render(() => 'x')).toThrow('fail');
  });

  it('enters error state on non-thenable throw', () => {
    const boundary = createSuspenseBoundary<string>();
    expect(() => boundary.render(() => { throw new Error('boom'); })).toThrow('boom');
    expect(boundary.getStatus()).toBe('error');
  });

  it('calls onRecover when promise resolves', async () => {
    const onRecover = vi.fn();
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
      onRecover,
    });
    let resolve: (v: string) => void;
    const thenable = createThenable<string>((r) => { resolve = r; });

    boundary.render(() => { throw thenable; });
    resolve!('ok');
    await delay(5);

    expect(onRecover).toHaveBeenCalledOnce();
  });

  it('calls onError when promise rejects', async () => {
    const onError = vi.fn();
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
      onError,
    });
    let reject: (r: unknown) => void;
    const thenable = createThenable<string>((_, rej) => { reject = rej; });

    boundary.render(() => { throw thenable; });
    reject!(new Error('nope'));
    await delay(5);

    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('SuspenseBoundary — fallback behavior', () => {
  it('renders fallback string on suspend', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => '<Spinner />',
    });
    const thenable = createThenable<string>(() => {});

    const result = boundary.render(() => { throw thenable; });
    expect(result).toBe('<Spinner />');
  });

  it('throws thenable when no fallback set', () => {
    const boundary = createSuspenseBoundary<string>();
    const thenable = createThenable<string>(() => {});

    let thrown: unknown;
    try { boundary.render(() => { throw thenable; }); } catch (e) { thrown = e; }
    expect(thrown).toBe(thenable);
  });

  it('dynamic setFallback replaces existing fallback', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'old fallback',
    });
    boundary.setFallback(() => 'new fallback');

    const thenable = createThenable<string>(() => {});
    const result = boundary.render(() => { throw thenable; });
    expect(result).toBe('new fallback');
  });

  it('continues showing fallback on subsequent renders while pending', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    const thenable = createThenable<string>(() => {});

    boundary.render(() => 'first');
    boundary.render(() => { throw thenable; });
    expect(boundary.getStatus()).toBe('fallback');

    const result = boundary.render(() => { throw thenable; });
    expect(result).toBe('loading...');
  });
});

describe('SuspenseBoundary — retrieve lifecycle', () => {
  it('supports full suspend → resolve → retry cycle', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    let resolve: (v: string) => void;
    const thenable = createThenable<string>((r) => { resolve = r; });

    boundary.render(() => { throw thenable; });
    expect(boundary.getStatus()).toBe('fallback');

    resolve!('final data');
    await delay(5);
    expect(boundary.getStatus()).toBe('visible');

    const result = boundary.render(() => 'final data');
    expect(result).toBe('final data');
    expect(boundary.getPrimaryContent()).toBe('final data');
  });

  it('offscreen content is the last successful render', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });

    boundary.render(() => 'version 1');
    boundary.render(() => 'version 2');

    const thenable = createThenable<string>(() => {});
    boundary.render(() => { throw thenable; });

    expect(boundary.getOffscreenContent()).toBe('version 2');
  });
});

describe('SuspenseBoundary — error handling', () => {
  it('stays in error state on repeated renders', () => {
    const boundary = createSuspenseBoundary<string>();
    expect(() => boundary.render(() => { throw new Error('die'); })).toThrow('die');
    expect(boundary.getStatus()).toBe('error');

    expect(() => boundary.render(() => 'x')).toThrow('die');
  });

  it('reset recovers from error state', () => {
    const boundary = createSuspenseBoundary<string>();
    expect(() => boundary.render(() => { throw new Error('tmp'); })).toThrow('tmp');
    expect(boundary.getStatus()).toBe('error');

    boundary.reset();
    expect(boundary.getStatus()).toBe('visible');
    expect(boundary.render(() => 'ok')).toBe('ok');
  });

  it('reset clears offscreen content', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    boundary.render(() => 'content');
    const thenable = createThenable<string>(() => {});
    boundary.render(() => { throw thenable; });
    expect(boundary.getOffscreenContent()).toBe('content');

    boundary.reset();
    expect(boundary.getOffscreenContent()).toBeNull();
  });
});

describe('SuspenseBoundary — stale resolution guards', () => {
  it('ignores resolution of stale thenable after reset', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    let resolve1: (v: string) => void;
    const t1 = createThenable<string>((r) => { resolve1 = r; });

    boundary.render(() => { throw t1; });
    boundary.reset();
    expect(boundary.getStatus()).toBe('visible');

    resolve1!('stale');
    await delay(5);
    expect(boundary.getStatus()).toBe('visible');
  });

  it('ignores rejection of stale thenable after reset', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    let reject1: (r: unknown) => void;
    const t1 = createThenable<string>((_, rej) => { reject1 = rej; });

    boundary.render(() => { throw t1; });
    boundary.reset();

    reject1!(new Error('stale error'));
    await delay(5);
    expect(boundary.getStatus()).toBe('visible');
  });

  it('ignores resolution of stale thenable after new render via reset', async () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    let resolve1: (v: string) => void;
    const t1 = createThenable<string>((r) => { resolve1 = r; });

    boundary.render(() => { throw t1; });
    boundary.reset();

    boundary.render(() => 'immediate data');
    expect(boundary.getPrimaryContent()).toBe('immediate data');

    resolve1!('stale');
    await delay(5);
    expect(boundary.getStatus()).toBe('visible');
    expect(boundary.getPrimaryContent()).toBe('immediate data');
  });
});

describe('SuspenseBoundary — timeout', () => {
  it('enters error state after timeout expires', async () => {
    const onError = vi.fn();
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
      timeoutMs: 20,
      onError,
    });
    const thenable = createThenable<string>(() => {});

    boundary.render(() => { throw thenable; });
    expect(boundary.getStatus()).toBe('fallback');

    await delay(50);
    expect(boundary.getStatus()).toBe('error');
    expect(onError).toHaveBeenCalledOnce();
  });

  it('timeout does not fire if promise resolves first', async () => {
    const onError = vi.fn();
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
      timeoutMs: 50,
      onError,
    });
    let resolve: (v: string) => void;
    const thenable = createThenable<string>((r) => { resolve = r; });

    boundary.render(() => { throw thenable; });
    resolve!('fast');
    await delay(10);
    expect(boundary.getStatus()).toBe('visible');
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('SuspenseBoundary — snapshot', () => {
  it('provides accurate snapshot in visible state', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    boundary.render(() => 'first');
    boundary.render(() => 'hello');

    const snap = boundary.getSnapshot();
    expect(snap.status).toBe('visible');
    expect(snap.hasOffscreenContent).toBe(true);
    expect(snap.hasFallback).toBe(true);
    expect(snap.error).toBeNull();
  });

  it('provides accurate snapshot in fallback state', () => {
    const boundary = createSuspenseBoundary<string>({
      fallback: () => 'loading...',
    });
    boundary.render(() => 'initial');
    const thenable = createThenable<string>(() => {});
    boundary.render(() => { throw thenable; });

    const snap = boundary.getSnapshot();
    expect(snap.status).toBe('fallback');
    expect(snap.hasOffscreenContent).toBe(true);
  });

  it('provides accurate snapshot in error state', () => {
    const boundary = createSuspenseBoundary<string>();
    expect(() => boundary.render(() => { throw new Error('fail'); })).toThrow('fail');

    const snap = boundary.getSnapshot();
    expect(snap.status).toBe('error');
    expect(snap.error).toBeInstanceOf(Error);
  });
});

describe('createRootSuspenseSystem', () => {
  it('returns root boundary', () => {
    const system = createRootSuspenseSystem();
    expect(system.rootBoundary).toBeDefined();
    expect(system.rootBoundary.getStatus()).toBe('visible');
  });

  it('renderWithSuspense returns value on success', () => {
    const system = createRootSuspenseSystem();
    const result = system.renderWithSuspense(() => 'hello');
    expect(result).toBe('hello');
  });

  it('renderWithSuspense returns undefined on suspend', () => {
    const system = createRootSuspenseSystem();
    const thenable = createThenable<string>(() => {});
    const result = system.renderWithSuspense(() => { throw thenable; });
    expect(result).toBeUndefined();
  });

  it('waitForRoot resolves after thenable resolves', async () => {
    const system = createRootSuspenseSystem();
    let resolve: (v: string) => void;
    const thenable = createThenable<string>((r) => { resolve = r; });

    system.renderWithSuspense(() => { throw thenable; }, () => 'loading');
    const waiter = system.waitForRoot();
    resolve!('done');
    await expect(waiter).resolves.toBeUndefined();
    expect(system.getSnapshot().status).toBe('visible');
  });
});

describe('isThenable helper', () => {
  it('detects thenable objects', () => {
    expect(isThenable({ then: () => {} })).toBe(true);
  });

  it('rejects null', () => {
    expect(isThenable(null)).toBe(false);
  });

  it('rejects plain objects', () => {
    expect(isThenable({})).toBe(false);
  });

  it('rejects functions', () => {
    expect(isThenable(() => {})).toBe(false);
  });

  it('detects Promise as thenable', () => {
    expect(isThenable(Promise.resolve(42))).toBe(true);
  });
});
