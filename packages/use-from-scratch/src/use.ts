import type { Thenable } from './types';
import { normalizeError } from './thenable';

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
