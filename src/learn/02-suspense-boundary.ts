import type { Thenable } from './01-use-from-scratch';

export type BoundaryStatus = 'initial' | 'loading' | 'ready' | 'error';

export interface SuspenseBoundary {
  render<T>(renderFn: () => T): T;
  status: () => BoundaryStatus;
  error: () => unknown;
  reset: () => void;
}

export function createSuspenseBoundary(): SuspenseBoundary {
  let boundaryStatus: BoundaryStatus = 'initial';
  let caughtError: unknown = null;
  let pendingThenable: Thenable<unknown> | null = null;
  let retryFns: Array<() => void> = [];

  function notifyRetry() {
    const fns = retryFns;
    retryFns = [];
    fns.forEach(fn => fn());
  }

  function handleCaughtThenable(thenable: Thenable<unknown>) {
    pendingThenable = thenable;
    boundaryStatus = 'loading';

    thenable.then(
      () => {
        if (pendingThenable === thenable) {
          pendingThenable = null;
          boundaryStatus = 'ready';
          notifyRetry();
        }
      },
      (reason) => {
        if (pendingThenable === thenable) {
          pendingThenable = null;
          boundaryStatus = 'error';
          caughtError = reason;
          notifyRetry();
        }
      },
    );
  }

  return {
    render<T>(renderFn: () => T): T {
      if (boundaryStatus === 'error') {
        throw caughtError;
      }

      if (boundaryStatus === 'loading') {
        throw pendingThenable;
      }

      try {
        const result = renderFn();
        boundaryStatus = 'ready';
        return result;
      } catch (thrown: unknown) {
        if (
          thrown !== null &&
          typeof thrown === 'object' &&
          'then' in (thrown as Record<string, unknown>)
        ) {
          handleCaughtThenable(thrown as Thenable<unknown>);
          throw pendingThenable;
        }
        boundaryStatus = 'error';
        caughtError = thrown;
        throw thrown;
      }
    },

    status() {
      return boundaryStatus;
    },

    error() {
      return caughtError;
    },

    reset() {
      boundaryStatus = 'initial';
      caughtError = null;
      pendingThenable = null;
    },
  };
}

export function renderWithSuspense<T>(
  boundary: SuspenseBoundary,
  renderFn: () => T,
  onFallback?: () => void,
  onError?: (error: unknown) => void,
  maxRetries: number = 3,
): T | undefined {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return boundary.render(renderFn);
    } catch (thrown: unknown) {
      const isThenable =
        thrown !== null &&
        typeof thrown === 'object' &&
        'then' in (thrown as Record<string, unknown>);

      if (isThenable) {
        onFallback?.();
        throw thrown;
      }

      onError?.(thrown);
      return undefined;
    }
  }

  return undefined;
}

export function waitForBoundary(boundary: SuspenseBoundary): Promise<void> {
  if (boundary.status() === 'ready' || boundary.status() === 'error') {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    function check() {
      if (boundary.status() === 'ready' || boundary.status() === 'error') {
        resolve();
        return;
      }
      setTimeout(check, 0);
    }
    check();
  });
}

export function createAsyncRenderer() {
  let renderCount = 0;

  function render(id: string, data: string): string {
    renderCount++;
    return `${id}:${data}:${renderCount}`;
  }

  render.reset = () => { renderCount = 0; };
  render.getCount = () => renderCount;

  return render;
}
