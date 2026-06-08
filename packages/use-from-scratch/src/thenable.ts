import type { Thenable } from './types';

export function normalizeError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  if (typeof reason === 'string') return new Error(reason);
  return new Error(`Unhandled Promise rejection: ${String(reason)}`);
}

export function createThenable<T>(
  executor: (resolve: (value: T) => void, reject: (reason: unknown) => void) => void,
): Thenable<T> {
  let resolve: (value: T) => void;
  let reject: (reason: unknown) => void;

  const thenable: Thenable<T> = {
    then(onFulfilled, onRejected) {
      if (thenable.status === 'fulfilled') {
        onFulfilled(thenable.value as T);
      } else if (thenable.status === 'rejected') {
        onRejected(thenable.reason);
      } else {
        pendingFulfill = onFulfilled;
        pendingReject = onRejected;
      }
    },
  };

  let pendingFulfill: ((value: T) => void) | undefined;
  let pendingReject: ((reason: unknown) => void) | undefined;

  resolve = (value) => {
    if (thenable.status === 'fulfilled' || thenable.status === 'rejected') return;
    thenable.status = 'fulfilled';
    thenable.value = value;
    pendingFulfill?.(value);
  };

  reject = (reason) => {
    if (thenable.status === 'fulfilled' || thenable.status === 'rejected') return;
    const normalized = normalizeError(reason);
    thenable.status = 'rejected';
    thenable.reason = normalized;
    pendingReject?.(normalized);
  };

  executor(resolve, reject);

  return thenable;
}

export function isThenable(value: unknown): value is Thenable<unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    'then' in value &&
    typeof (value as Record<string, unknown>).then === 'function'
  );
}
