import { use, useSyncExternalStore } from 'react';
import { getThenable, readCache, subscribeToKey } from '@sledge/cache';

export function useSledge<T>(
  key: string,
  fetcher: () => Promise<T>,
): T {
  const thenable = getThenable(key, fetcher);
  return use(thenable as any);
}

export function useSledgeLive<T>(
  key: string,
  fetcher: () => Promise<T>,
): T {
  const thenable = getThenable(key, fetcher);

  const snapshot = useSyncExternalStore(
    (onStoreChange: () => void) => subscribeToKey(key, onStoreChange),
    () => readCache<T>(key),
    () => undefined,
  );

  if (snapshot === undefined) {
    return use(thenable as any);
  }

  return snapshot;
}
