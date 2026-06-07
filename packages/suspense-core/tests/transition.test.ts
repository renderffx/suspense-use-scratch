import { describe, it, expect, vi } from 'vitest';
import { startTransition, isInTransition, getTransitionLane, createTransitionManager } from '../src/transition';
import { Lanes } from '../src/types';

describe('startTransition', () => {
  it('sets transition context during execution', () => {
    let inside = false;
    startTransition(() => {
      inside = isInTransition();
    });
    expect(inside).toBe(true);
  });

  it('isInTransition returns false outside transition', () => {
    expect(isInTransition()).toBe(false);
  });

  it('nested transitions inherit parent context', () => {
    let outer: boolean | null = null;
    let inner: boolean | null = null;

    startTransition(() => {
      outer = isInTransition();
      startTransition(() => {
        inner = isInTransition();
      });
    });

    expect(outer).toBe(true);
    expect(inner).toBe(true);
  });

  it('transition lane progresses on nesting', () => {
    let lane1: number | null = null;
    let lane2: number | null = null;

    startTransition(() => {
      lane1 = getTransitionLane();
      startTransition(() => {
        lane2 = getTransitionLane();
      });
    });

    expect(lane1).toBe(Lanes.TransitionHigh);
    expect(lane2).toBe(Lanes.TransitionLow);
  });
});

describe('createTransitionManager', () => {
  it('starts with isPending = false', () => {
    const tm = createTransitionManager();
    expect(tm.getIsPending()).toBe(false);
  });

  it('sets isPending during transition', () => {
    const tm = createTransitionManager();
    tm.start(() => {
      expect(tm.getIsPending()).toBe(true);
    });
    expect(tm.getIsPending()).toBe(false);
  });

  it('notifies subscribers on pending state changes', () => {
    const tm = createTransitionManager();
    const fn = vi.fn();
    tm.subscribe(fn);

    tm.start(() => {});
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenCalledWith(true);
    expect(fn).toHaveBeenCalledWith(false);
  });

  it('unsubscribe stops notifications', () => {
    const tm = createTransitionManager();
    const fn = vi.fn();
    const unsub = tm.subscribe(fn);
    unsub();

    tm.start(() => {});
    expect(fn).not.toHaveBeenCalled();
  });

  it('handles nested start calls', () => {
    const tm = createTransitionManager();
    const fn = vi.fn();
    tm.subscribe(fn);

    tm.start(() => {
      tm.start(() => {});
    });

    expect(fn).toHaveBeenCalledWith(true);
    expect(fn).toHaveBeenCalledWith(false);
  });

  it('handles multiple concurrent transitions', () => {
    const tm = createTransitionManager();
    const states: boolean[] = [];
    tm.subscribe((p) => states.push(p));

    tm.start(() => {
      tm.start(() => {
        tm.start(() => {
          // deeply nested
        });
      });
    });

    expect(tm.getIsPending()).toBe(false);
    expect(states.filter(Boolean).length).toBeGreaterThan(0);
  });
});
