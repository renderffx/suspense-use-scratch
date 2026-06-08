export interface Thenable<T> {
  then: (
    onFulfilled: (value: T) => void,
    onRejected: (reason: unknown) => void,
  ) => void;
  status?: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
  reason?: unknown;
}

export type BoundaryStatus = 'visible' | 'fallback' | 'error';

export interface BoundarySnapshot {
  status: BoundaryStatus;
  hasOffscreenContent: boolean;
  hasFallback: boolean;
  error: unknown;
  generation: number;
}

export interface BoundaryConfig {
  fallback?: () => string;
  onError?: (error: unknown) => void;
  onRecover?: () => void;
  timeoutMs?: number;
}

export type Lane = number;

export const Lanes = {
  Sync: 1 << 0,
  Default: 1 << 1,
  TransitionHigh: 1 << 2,
  TransitionLow: 1 << 3,
} as const;

export type TransitionContext = {
  isTransition: boolean;
  lane: Lane;
};
