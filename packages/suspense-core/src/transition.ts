import type { TransitionContext, Lane } from './types';
import { Lanes } from './types';

let currentTransition: TransitionContext | null = null;

export function startTransition(fn: () => void): void {
  const prev = currentTransition;
  const parentLane = prev?.lane ?? Lanes.Default;
  const childLane = parentLane === Lanes.Default ? Lanes.TransitionHigh : parentLane << 1;

  currentTransition = {
    isTransition: true,
    lane: childLane <= Lanes.TransitionLow ? childLane : Lanes.TransitionLow,
  };

  try {
    fn();
  } finally {
    currentTransition = prev;
  }
}

export function isInTransition(): boolean {
  return currentTransition !== null;
}

export function getTransitionLane(): Lane {
  return currentTransition?.lane ?? Lanes.Default;
}

export function getTransitionContext(): TransitionContext {
  return currentTransition ?? { isTransition: false, lane: Lanes.Default };
}

export function createTransitionManager() {
  let isPending = false;
  let pendingCount = 0;
  let listeners: Array<(pending: boolean) => void> = [];

  function start(fn: () => void): void {
    pendingCount++;
    isPending = true;
    notify();

    startTransition(() => {
      try {
        fn();
      } finally {
        pendingCount--;
        if (pendingCount === 0) {
          isPending = false;
          notify();
        }
      }
    });
  }

  function notify(): void {
    for (const fn of listeners) fn(isPending);
  }

  function subscribe(fn: (pending: boolean) => void): () => void {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  }

  function getIsPending(): boolean {
    return isPending;
  }

  return { start, subscribe, getIsPending };
}
