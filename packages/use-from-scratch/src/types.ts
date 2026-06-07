export interface Thenable<T> {
  then: (
    onFulfilled: (value: T) => void,
    onRejected: (reason: unknown) => void,
  ) => void;
  status?: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
  reason?: unknown;
}

export type CacheStatus = 'pending' | 'fulfilled' | 'rejected';
