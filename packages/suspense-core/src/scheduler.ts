import type { Lane } from './types';
import { Lanes } from './types';

export class Scheduler {
  private pendingLanes = 0;
  private suspendedLanes = 0;
  private pingedLanes = 0;
  private pingCallbacks = new Map<Lane, Array<() => void>>();

  requestUpdate(lane: Lane): void {
    this.pendingLanes |= lane;
  }

  suspend(lane: Lane): void {
    this.suspendedLanes |= lane;
  }

  ping(lane: Lane): void {
    this.pingedLanes |= lane;
    const cbs = this.pingCallbacks.get(lane);
    if (cbs) {
      this.pingCallbacks.delete(lane);
      for (const cb of cbs) cb();
    }
  }

  onPing(lane: Lane, cb: () => void): void {
    const existing = this.pingCallbacks.get(lane);
    if (existing) {
      existing.push(cb);
    } else {
      this.pingCallbacks.set(lane, [cb]);
    }
  }

  shouldRender(lane: Lane): boolean {
    const inPending = (this.pendingLanes & lane) !== 0;
    const isSuspended = (this.suspendedLanes & lane) !== 0;
    const isPinged = (this.pingedLanes & lane) !== 0;
    return inPending && (!isSuspended || isPinged);
  }

  getNextLane(): Lane | null {
    const order: Lane[] = [Lanes.Sync, Lanes.Default, Lanes.TransitionHigh, Lanes.TransitionLow];
    for (const lane of order) {
      if (this.shouldRender(lane)) return lane;
    }
    return null;
  }

  clearLane(lane: Lane): void {
    this.pendingLanes &= ~lane;
    this.suspendedLanes &= ~lane;
    this.pingedLanes &= ~lane;
  }

  isSuspended(lane: Lane): boolean {
    return (this.suspendedLanes & lane) !== 0;
  }

  isPinged(lane: Lane): boolean {
    return (this.pingedLanes & lane) !== 0;
  }

  getPendingLanes(): number {
    return this.pendingLanes;
  }

  getSuspendedLanes(): number {
    return this.suspendedLanes;
  }

  reset(): void {
    this.pendingLanes = 0;
    this.suspendedLanes = 0;
    this.pingedLanes = 0;
    this.pingCallbacks.clear();
  }
}
