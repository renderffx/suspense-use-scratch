export interface Thenable<T> {
  then: (
    onFulfilled: (value: T) => void,
    onRejected: (reason: unknown) => void,
  ) => void;
  status?: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
  reason?: unknown;
}

export function use<T>(thenable: Thenable<T>): T {
  const status = thenable.status;

  if (status === 'fulfilled') {
    return thenable.value as T;
  }

  if (status === 'rejected') {
    throw thenable.reason;
  }

  if (status === 'pending') {
    throw thenable;
  }

  thenable.status = 'pending';

  thenable.then(
    (value) => {
      thenable.status = 'fulfilled';
      thenable.value = value;
    },
    (reason) => {
      thenable.status = 'rejected';
      thenable.reason = reason;
    },
  );

  throw thenable;
}

function normalizeError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  if (typeof reason === 'string') return new Error(reason);
  return new Error(`Unhandled Promise rejection: ${String(reason)}`);
}

export function useSafely<T>(thenable: Thenable<T>): T {
  const status = thenable.status;

  if (status === 'fulfilled') {
    return thenable.value as T;
  }

  if (status === 'rejected') {
    throw normalizeError(thenable.reason);
  }

  if (status === 'pending') {
    throw thenable;
  }

  thenable.status = 'pending';

  thenable.then(
    (value) => {
      thenable.status = 'fulfilled';
      thenable.value = value;
    },
    (reason) => {
      const normalized = normalizeError(reason);
      thenable.status = 'rejected';
      thenable.reason = normalized;
    },
  );

  throw thenable;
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
