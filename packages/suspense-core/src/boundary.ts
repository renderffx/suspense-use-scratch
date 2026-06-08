import type { Thenable } from './types';
import type { BoundaryStatus, BoundarySnapshot, BoundaryConfig, Lane } from './types';

export function isThenable(value: unknown): value is Thenable<unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    'then' in value &&
    typeof (value as Record<string, unknown>).then === 'function'
  );
}

export interface SuspenseBoundary<T> {
  render(fn: () => T, lane?: Lane): T;
  getStatus(): BoundaryStatus;
  getSnapshot(): BoundarySnapshot;
  getError(): unknown;
  reset(): void;
  setFallback(fn: () => string): void;
  getOffscreenContent(): T | null;
  getPrimaryContent(): T | null;
}

export function createSuspenseBoundary<T>(
  config: BoundaryConfig = {},
): SuspenseBoundary<T> {
  let status: BoundaryStatus = 'visible';
  let primaryContent: T | null = null;
  let offscreenContent: T | null = null;
  let activeThenable: Thenable<unknown> | null = null;
  let caughtError: unknown = null;
  let generation = 0;
  let fallbackFn: (() => string) | null = config.fallback ?? null;
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  function clearTimeoutHandle(): void {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
  }

  function handleThenableThrow(thenable: Thenable<unknown>, lane: Lane | undefined): T {
    generation++;
    offscreenContent = primaryContent;
    activeThenable = thenable;
    status = 'fallback';
    clearTimeoutHandle();

    if (config.timeoutMs !== undefined && config.timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        if (activeThenable === thenable && status === 'fallback') {
          status = 'error';
          caughtError = new Error(`Suspense timeout after ${config.timeoutMs}ms`);
          activeThenable = null;
          config.onError?.(caughtError);
        }
      }, config.timeoutMs);
    }

    const gen = generation;

    thenable.then(
      () => {
        if (generation !== gen || activeThenable !== thenable) return;
        status = 'visible';
        activeThenable = null;
        clearTimeoutHandle();
        config.onRecover?.();
      },
      (err: unknown) => {
        if (generation !== gen || activeThenable !== thenable) return;
        status = 'error';
        caughtError = err;
        activeThenable = null;
        clearTimeoutHandle();
        config.onError?.(err);
      },
    );

    if (fallbackFn) {
      if (lane !== undefined && offscreenContent !== null) {
        return offscreenContent;
      }
      return fallbackFn() as unknown as T;
    }

    throw thenable;
  }

  return {
    render(fn: () => T, lane?: Lane): T {
      if (status === 'error') {
        throw caughtError;
      }

      if (status === 'fallback') {
        if (lane !== undefined && offscreenContent !== null) {
          return offscreenContent;
        }
        if (fallbackFn) {
          return fallbackFn() as unknown as T;
        }
        if (activeThenable) {
          throw activeThenable;
        }
        status = 'visible';
      }

      try {
        const result = fn();
        offscreenContent = primaryContent;
        primaryContent = result;
        status = 'visible';
        clearTimeoutHandle();
        return result;
      } catch (thrown: unknown) {
        if (isThenable(thrown)) {
          return handleThenableThrow(thrown as Thenable<unknown>, lane);
        }
        status = 'error';
        caughtError = thrown;
        throw thrown;
      }
    },

    getStatus(): BoundaryStatus {
      return status;
    },

    getSnapshot(): BoundarySnapshot {
      return {
        status,
        hasOffscreenContent: offscreenContent !== null,
        hasFallback: fallbackFn !== null,
        error: caughtError,
        generation,
      };
    },

    getError(): unknown {
      return caughtError;
    },

    reset(): void {
      status = 'visible';
      caughtError = null;
      activeThenable = null;
      offscreenContent = null;
      generation++;
      clearTimeoutHandle();
    },

    setFallback(fn: () => string): void {
      fallbackFn = fn;
    },

    getOffscreenContent(): T | null {
      return offscreenContent;
    },

    getPrimaryContent(): T | null {
      return primaryContent;
    },
  };
}

export interface RootSuspenseSystem {
  rootBoundary: SuspenseBoundary<string>;
  renderWithSuspense(
    renderFn: () => string,
    fallback?: () => string,
  ): string | undefined;
  waitForRoot(): Promise<void>;
  getSnapshot(): BoundarySnapshot;
}

export function createRootSuspenseSystem(
  config: BoundaryConfig = {},
): RootSuspenseSystem {
  const rootBoundary = createSuspenseBoundary<string>(config);

  return {
    rootBoundary,

    renderWithSuspense(
      renderFn: () => string,
      fallback?: () => string,
    ): string | undefined {
      if (fallback) rootBoundary.setFallback(fallback);

      try {
        return rootBoundary.render(renderFn);
      } catch (thrown: unknown) {
        if (isThenable(thrown)) {
          return undefined;
        }
        throw thrown;
      }
    },

    async waitForRoot(): Promise<void> {
      return new Promise((resolve) => {
        function check() {
          const snap = rootBoundary.getSnapshot();
          if (snap.status === 'visible' || snap.status === 'error') {
            resolve();
            return;
          }
          setTimeout(check, 0);
        }
        check();
      });
    },

    getSnapshot(): BoundarySnapshot {
      return rootBoundary.getSnapshot();
    },
  };
}
