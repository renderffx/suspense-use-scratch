import { describe, it, expect } from 'vitest';
import { Scheduler } from '../src/scheduler';
import { Lanes } from '../src/types';

describe('Scheduler — lane model', () => {
  it('starts with no pending lanes', () => {
    const s = new Scheduler();
    expect(s.getNextLane()).toBeNull();
    expect(s.getPendingLanes()).toBe(0);
  });

  it('requestUpdate adds lane to pending', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Default);
    expect(s.shouldRender(Lanes.Default)).toBe(true);
    expect(s.getNextLane()).toBe(Lanes.Default);
  });

  it('suspend blocks lane from rendering', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Default);
    s.suspend(Lanes.Default);
    expect(s.shouldRender(Lanes.Default)).toBe(false);
    expect(s.getNextLane()).toBeNull();
  });

  it('ping unblocks a suspended lane', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Default);
    s.suspend(Lanes.Default);
    s.ping(Lanes.Default);
    expect(s.shouldRender(Lanes.Default)).toBe(true);
    expect(s.getNextLane()).toBe(Lanes.Default);
  });

  it('clearLane removes lane from all masks', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Sync);
    s.suspend(Lanes.Sync);
    s.ping(Lanes.Sync);
    s.clearLane(Lanes.Sync);
    expect(s.getNextLane()).toBeNull();
    expect(s.isSuspended(Lanes.Sync)).toBe(false);
    expect(s.isPinged(Lanes.Sync)).toBe(false);
  });

  it('supports multiple lanes simultaneously', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Sync | Lanes.Default);
    expect(s.shouldRender(Lanes.Sync)).toBe(true);
    expect(s.shouldRender(Lanes.Default)).toBe(true);

    s.suspend(Lanes.Default);
    expect(s.shouldRender(Lanes.Default)).toBe(false);
    expect(s.shouldRender(Lanes.Sync)).toBe(true);
    expect(s.getNextLane()).toBe(Lanes.Sync);
  });

  it('returns lanes in priority order', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Default | Lanes.Sync);
    expect(s.getNextLane()).toBe(Lanes.Sync);
  });

  it('prioritizes Sync over TransitionLow', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.TransitionLow | Lanes.Sync);
    expect(s.getNextLane()).toBe(Lanes.Sync);
  });

  it('ping fires registered callbacks', () => {
    const s = new Scheduler();
    let called = false;
    s.onPing(Lanes.Default, () => { called = true; });
    s.ping(Lanes.Default);
    expect(called).toBe(true);
  });

  it('onPing fires multiple callbacks', () => {
    const s = new Scheduler();
    let count = 0;
    s.onPing(Lanes.Default, () => { count++; });
    s.onPing(Lanes.Default, () => { count++; });
    s.ping(Lanes.Default);
    expect(count).toBe(2);
  });

  it('reset clears everything', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Sync | Lanes.Default);
    s.suspend(Lanes.Default);
    s.ping(Lanes.Default);
    s.reset();
    expect(s.getPendingLanes()).toBe(0);
    expect(s.getSuspendedLanes()).toBe(0);
    expect(s.getNextLane()).toBeNull();
  });

  it('full lifecycle: request → suspend → ping → render', () => {
    const s = new Scheduler();
    s.requestUpdate(Lanes.Default);
    s.suspend(Lanes.Default);

    // Simulate promise resolving
    s.ping(Lanes.Default);
    expect(s.shouldRender(Lanes.Default)).toBe(true);

    s.clearLane(Lanes.Default);
    expect(s.getNextLane()).toBeNull();
  });

  it('multiple suspend/ping cycles', () => {
    const s = new Scheduler();
    for (let i = 0; i < 10; i++) {
      s.requestUpdate(Lanes.Default);
      s.suspend(Lanes.Default);
      expect(s.shouldRender(Lanes.Default)).toBe(false);
      s.ping(Lanes.Default);
      expect(s.shouldRender(Lanes.Default)).toBe(true);
      s.clearLane(Lanes.Default);
    }
  });
});
