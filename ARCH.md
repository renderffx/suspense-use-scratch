# Sledge Architecture

## 1. Module-Level Singleton Cache Registry

The cache is a `Map<string, CacheEntry>` at module scope — created once when the module is first imported, lives for the program lifetime, never recreated.

```
const registry = new Map<string, CacheEntry<any>>();
```

Each entry stores the exact Thenable contract React 19's `use()` reads:

```
interface CacheEntry<T> {
  status: 'pending' | 'fulfilled' | 'rejected';
  promise: Promise<T>;
  value: T | undefined;
  reason: unknown;
}
```

The `promise` is the raw Promise returned by the fetcher. `status`, `value`, and `reason` are also attached directly to the Promise object itself via `(promise as any).status = 'pending'` because React's `use()` reads these properties FROM the thenable object, not from a wrapper.

The registry is a singleton because React's Suspense retry mechanism re-executes the component from scratch. If the cache were scoped to a component lifecycle, the retry would create a new cache miss → new Promise → new Suspense → infinite loop.

## 2. Thenable Contract (React 19 use())

React 19's `use()` reads three properties directly from the thenable object:

```
┌─────────────────────────────────────────────────────────────┐
│  use(thenable)                                               │
│                                                              │
│  1. Check thenable.status:                                   │
│     'fulfilled' → return thenable.value  (sync, no suspend)  │
│     'rejected'  → throw thenable.reason  (→ ErrorBoundary)   │
│                                                              │
│  2. If status is neither (undefined or unknown):              │
│     Attach .then() handlers that set status/value/reason     │
│     on the thenable object itself                            │
│                                                              │
│  3. throw thenable  → Fiber catches → Suspense boundary      │
└─────────────────────────────────────────────────────────────┘
```

The Sledge cache sets `(promise as any).status = 'pending'` before returning it. This tells `use()` "this thenable is already tracked — skip step 2, go directly to step 3." The `.then()` handlers in `getThenable` update the same properties:

```
promise.then(
  (value) => {
    fresh.status = 'fulfilled';
    fresh.value = value;
    (promise as any).status = 'fulfilled';
    (promise as any).value = value;
    notifyKey(key);
  },
  (reason) => {
    fresh.status = 'rejected';
    fresh.reason = reason;
    (promise as any).status = 'rejected';
    (promise as any).reason = reason;
    notifyKey(key);
  }
);
```

When the promise resolves and React retries the Suspense boundary, `use()` sees `thenable.status === 'fulfilled'` and returns `thenable.value` synchronously — no microtask, no second throw.

## 3. Fiber Suspense Flow

### Phase 1: Throw

```
Component: use(thenable)
            ↓
use() checks thenable.status === 'pending'
            ↓
use() executes: throw thenable
            ↓
Unwinds through beginWork() → renderWithHooks()
            ↓
throwException(root, returnFiber, sourceFiber, thrownValue, renderLanes)
```

### Phase 2: Detection in throwException

`throwException` examines the thrown value:

```
if (
  thrownValue !== null &&
  typeof thrownValue === 'object' &&
  typeof thrownValue.then === 'function'
) {
  // Thenable path → route to SuspenseComponent
  attachPingListener(root, wakeable, boundaryFiber, renderLanes);
  boundaryFiber.flags |= ShouldCapture;  // 128
  boundaryFiber.memoizedState.timedOut = true;
  sourceFiber.flags |= DidCapture;        // 64
  return;
}

// Non-thenable throw → ErrorBoundary path
```

The key discrimination is `typeof thrownValue.then === 'function'`. If the thrown value has a `.then` method, it's treated as a Suspense Thenable. If not, it's treated as an error and walks up to find an ErrorBoundary.

### Phase 3: Boundary Walk

`throwException` walks up the fiber tree from the source fiber through `return` pointers:

```
sourceFiber.return → parent → grandparent → ... → SuspenseComponent
```

Each `SuspenseComponent` has a `memoizedState.allowed` lane field. The walk checks whether the SuspenseComponent has authority over the current `renderLanes`. If yes, the boundary claims the throw. If no, it continues walking up.

When a boundary is found:

1. `attachPingListener` calls `thenable.then(ping, ping)` where `ping` schedules a retry
2. `boundaryFiber.flags |= ShouldCapture` marks the boundary for the commit phase
3. `boundaryFiber.memoizedState.timedOut = true` switches the boundary to fallback mode

### Phase 4: Offscreen Wrapper

When a Suspense boundary catches a throw, it does NOT unmount the primary children. Instead, it wraps them in an `OffscreenComponent` fiber (tag 24 in React 19):

```
SuspenseComponent
 ├── OffscreenComponent (mode: 'hidden')
 │    └── PrimaryContent fibers (preserved, hooks intact)
 └── Fallback fibers (rendered in place of primary)
```

The `OffscreenComponent` toggles between two modes:
- `visible` — primary content renders normally, DOM is attached
- `hidden` — primary content fibers exist but are not committed to DOM, no effects flush

When `timedOut = true`, React sets the Offscreen to `hidden`. The fiber tree for the primary content is fully preserved — all `useState`, `useRef`, `useEffect` (not flushed), and hook state survives. When `timedOut` returns to `false`, React sets Offscreen to `visible`, existing DOM nodes are reattached, and effects flush.

### Phase 5: Commit — Fallback Swap

During `commitMutationEffects`, the `ShouldCapture` flag is processed:

```
if (fiber.flags & ShouldCapture) {
  fiber.flags = (fiber.flags & ~ShouldCapture) | DidCapture;
  // Offscreen child → Visibility flag → hide primary DOM
  // Insert fallback DOM nodes
}
```

The `Visibility` flag on the Offscreen fiber triggers `hideDOM()` (sets `display: none` or detaches nodes) or `showDOM()` (restores display). React does not delete the DOM nodes — it hides them.

### Phase 6: Ping and Retry

When the promise resolves, the ping callback fires:

```
function ping() {
  markRootUpdated(root, pingedLanes, ping);
  ensureRootIsScheduled(root);
  removeFromSuspendedLanes(root, pingedLanes);
}
```

1. `markRootUpdated` adds the pinged lane to the root's update queue
2. `ensureRootIsScheduled` requests a Scheduler callback
3. `removeFromSuspendedLanes` unblocks the lane so the retry is not blocked

The retry is targeted — only the Suspense boundary subtree re-renders. The lane model ensures unrelated components are not re-rendered:

```
root.pendingLanes = bitmask of all pending work
root.suspendedLanes = bitmask of suspended lanes
root.pingedLanes = bitmask of lanes that resolved

A lane is renderable when:
  (lane & ~suspendedLanes) || (lane & pingedLanes)
```

When `ping()` sets the lane in `pingedLanes`, it becomes renderable even though it's still in `suspendedLanes`.

### Phase 7: Retry Render

On retry, the component re-executes:

```
Component: use(thenable)
            ↓
getThenable(key, fetcher) → returns same promise, now status: 'fulfilled'
            ↓
use() checks thenable.status === 'fulfilled'
            ↓
use() returns thenable.value
            ↓
Render completes normally — no throw
```

The commit phase then:
1. Clears `DidCapture` flag on the Suspense boundary
2. Sets `timedOut = false`
3. Sets Offscreen to `visible` mode
4. Removes fallback DOM
5. Reattaches primary content DOM
6. Flushes effects (useEffect callbacks fire)

## 4. useSyncExternalStore for Live Streams

`use()` is a one-shot Thenable consumer. A Promise resolves once. After resolution, `use()` returns the value synchronously — it has no mechanism to re-read a new value from the same thenable.

For streaming (WebSocket, SSE, WebRTC binary streams), data arrives continuously after the initial render. The cache entry's value is overwritten by `updateResource()`, but the original Promise is already settled.

`useSyncExternalStore` bridges this gap:

```
┌─────────────────────────────────────────────────────────────┐
│  useSyncExternalStore(subscribe, getSnapshot, getServerSSR)  │
│                                                              │
│  subscribe(callback):                                        │
│    Called on commit. Registers the store change callback.     │
│    Returns unsubscribe function called on unmount.            │
│                                                              │
│  getSnapshot():                                               │
│    Called during render. Returns current cache value.         │
│    React compares with Object.is() to detect changes.         │
│                                                              │
│  When updateResource → notifyKey → callback fires:            │
│    React schedules synchronous re-render from root            │
│    → getSnapshot() returns new value                          │
│    → Object.is(old, new) === false → component re-renders     │
└─────────────────────────────────────────────────────────────┘
```

The pattern in `useSledgeLive` combines both:

```
function useSledgeLive(key, fetcher) {
  const thenable = getThenable(key, fetcher);   // creates entry if missing
  const snapshot = useSyncExternalStore(         // subscribes on commit
    cb => subscribeToKey(key, cb),
    () => readCache(key),
    () => undefined
  );

  if (snapshot === undefined) {
    return use(thenable);   // suspends via use()
  }

  return snapshot;           // live data from cache
}
```

**First render**: `getThenable` creates a pending entry. `readCache` returns `undefined`. We call `use(thenable)` which checks `thenable.status === 'pending'` and throws → Suspense fallback.

**Promise resolves**: retry render. `getThenable` returns the fulfilled promise. `readCache` returns the value. We return the snapshot — no `use()` call. Commit phase sets up the subscription via `useSyncExternalStore`.

**Live update**: `updateResource(key, newData)` mutates the entry, calls `notifyKey(key)`. The store listener fires. React re-renders. `getSnapshot` returns the new value. Component updates.

## 5. Subscription System

The listener system is a `Map<string, Set<() => void>>`:

```
const listeners = new Map<string, Set<() => void>>();

function notifyKey(key: string): void {
  const set = listeners.get(key);
  if (set !== undefined) {
    set.forEach(fn => fn());
  }
}

export function subscribeToKey(key: string, listener: () => void): () => void {
  let set = listeners.get(key);
  if (set === undefined) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set!.delete(listener);
    if (set!.size === 0) {
      listeners.delete(key);
    }
  };
}
```

`notifyKey` is called by:
- Promise `.then()` handlers in `getThenable` (on resolve or reject)
- `updateResource` (on every push)

This is the same push-based notification model used by TanStack Query's `QueryObserver` and Relay's `Store` — external mutations notify subscribers synchronously.

## 6. Cache Functions

### getThenable(key, fetcher)

Returns the raw Promise (thenable) for a key. Creates the entry if it doesn't exist. Never throws.

```
getThenable(key, fetcher):
  cached = registry.get(key)
  if cached exists → return cached.promise

  promise = fetcher()
  validate promise.then is function

  fresh = { status: 'pending', promise, value: undefined, reason: undefined }
  (promise as any).status = 'pending'
  registry.set(key, fresh)

  promise.then(
    value → set fresh + thenable to fulfilled, notifyKey
    reason → set fresh + thenable to rejected, notifyKey
  )

  return promise
```

### getResource(key, fetcher)

Throw-based Suspense API. Returns value directly or throws the promise/reason.

```
getResource(key, fetcher):
  cached = registry.get(key)
  if cached exists:
    if fulfilled → return cached.value
    if rejected  → throw cached.reason
    if pending   → throw cached.promise

  thenable = getThenable(key, fetcher)
  throw thenable
```

### updateResource(key, newData)

Push-based mutation. Updates entry and notifies subscribers. For high-frequency streaming.

```
updateResource(key, newData):
  existing = registry.get(key)
  if existing exists:
    existing.value = newData
    existing.status = 'fulfilled'
    existing.reason = undefined
    (promise as any).status = 'fulfilled'
    (promise as any).value = newData
    notifyKey(key)
    return

  promise = Promise.resolve(newData)
  (promise as any).status = 'fulfilled'
  registry.set(key, { status: 'fulfilled', promise, value: newData })
  notifyKey(key)
```

### readCache(key)

Snapshot reader for `useSyncExternalStore`. Returns `undefined` if the entry doesn't exist or isn't fulfilled.

### subscribeToKey(key, listener)

Subscription for `useSyncExternalStore`. Registers a listener for key changes, returns unsubscribe function.

### clearCache(key?)

Removes single entry or clears entire cache. Used for invalidation and reset.

## 7. Key Stability Requirements

The key string is used as a `Map` key. This creates strict stability requirements:

```
Render 1: getThenable('user:42', fetchUser42)
           → cache miss → entry created → Suspense

Render 2 (retry): getThenable('user:42', fetchUser42)
           → cache HIT → returns value

If key changes:
Render 1: getThenable(String({id: 42}), fetchUser42)
           → cache miss on '[object Object]' → entry A

Render 2: getThenable(String({id: 42}), fetchUser42)
           → NEW STRING → cache miss → entry B → SUSPENSE AGAIN
           → entry A orphaned → React ping never fires
```

Key rules:
- Must be a non-empty string (`typeof key === 'string' && key.length > 0`)
- Must be deterministically derived from stable props/params
- Must NOT use `Math.random()`, `Date.now()`, `useId()`, or state that changes during suspension
- Must NOT embed key construction inside the fetcher closure

## 8. Fetcher Invariants

- Called exactly once per key. Never on retry.
- Must return a thenable (`typeof promise.then === 'function'`).
- The returned Promise is the exact object thrown/returned — React attaches `.then(ping, ping)` to it.
- After the entry is created, the fetcher reference can be garbage collected. The cache does not hold it.

## 9. Error Handling

Rejected promises are handled through `use()`'s contract:

```
thenable.status = 'rejected'
thenable.reason = error  // raw Error object

use(thenable):
  if thenable.status === 'rejected':
    throw thenable.reason  // raw throw → ErrorBoundary

throwException:
  typeof reason.then !== 'function'  // not Suspense
  → walk up to ErrorBoundary (class component with componentDidCatch)
  → set error state on boundary
```

Error rules:
- The rejection reason must be the raw Error/object. Never wrap in a new Error.
- Never `throw undefined` or `throw null` — if the promise rejects with a non-value, normalize to `new Error(String(reason))`.
- The ErrorBoundary must be a class component with `getDerivedStateFromError` or `componentDidCatch`.

## 10. Prefetching

`getThenable` can be called outside of React's render phase (event handlers, effects, module-level initialization):

```
// In an event handler:
function handlePrefetch() {
  getThenable('user:42', fetchUser42);
  // Entry created, promise starts fetching
}

// In a component:
function UserProfile() {
  // On render, the entry already exists (possibly fulfilled)
  // use() reads thenable.status → 'fulfilled' → returns synchronously
  const data = useSledge('user:42', fetchUser42);
  // No Suspense if prefetch completed
}
```

Rules:
- Prefetching must go through `getThenable` (same path as the hook)
- Must NOT be called during render (would create entry + possibly throw)
- Must NOT create a separate Promise (would create two cache entries for the same key)

## 11. React 18 vs React 19 Differences

| Aspect | React 18 | React 19 |
|---|---|---|
| Thenable consumption | Throw promise directly from render | `use(thenable)` is canonical |
| Conditional throw | Must always throw | `use()` can be called inside if/else |
| Thenable status tracking | Requires external cache | Built into `use()` |
| OffscreenComponent | Experimental | Stable (tag 24) |
| `use()` return | N/A | Returns unwrapped value |

## 12. Integration with TanStack Query / Relay Patterns

Sledge's design mirrors established patterns:

**TanStack Query v5 useSuspenseQuery:**
- Throws promise directly for Suspense (not `use()`)
- `useSyncExternalStore` for reactive updates via QueryObserver
- Background refetching triggers store updates → re-render
- Query cache is a module-level singleton (Map-like)

**Relay usePreloadedQuery:**
- Query references are thenable-compatible (have status/value/reason)
- Uses `use()` in React 19
- Store subscriptions via Relay's garbage-collected store
- Prefetching via `loadQuery()` which populates the store

**Sledge:**
- `use()` for initial Suspense — zero extra allocations
- `useSyncExternalStore` for live mutations — no observer layer
- Direct subscription on the cache entry — minimal indirection
- `updateResource()` is the sole mutation path — no background refetch

## 13. Render Path Purity

The hot (cache hit) path performs exactly:

```
1. Map.get(key)          — O(1) hash lookup
2. entry.status === 'fulfilled' — string comparison
3. return entry.value    — direct reference return
```

No objects created. No function calls. No try/catch. No promise allocations.

The cold (cache miss) path performs:

```
1. Map.get(key) → miss
2. fetcher() → Promise allocated
3. New CacheEntry object allocated
4. registry.set(key, entry) — Map insertion
5. promise.then(handlers) — microtask registration
6. throw promise — Suspense
```

The cold path only runs once per key. All subsequent calls are hot path.

## 14. Lane Model During Suspension

React 18+ uses a bitmask-based lane model for scheduling:

```
SyncLane        = 0b0000000000000000000000000000001
InputLane       = 0b0000000000000000000000000000010
DefaultLane     = 0b0000000000000000000000000000100
TransitionLane  = 0b0000000000000000000000000001000

root.suspendedLanes[renderLanes] = true
// Blocks these lanes from rendering

root.pingedLanes[renderLanes] = true  // on ping()
// Unblocks — next render attempt picks up these lanes
```

When a component suspends, the render lanes are added to `suspendedLanes`. This prevents the same lanes from being picked up again until the promise resolves. When the ping fires, the lanes are added to `pingedLanes`, which takes priority over `suspendedLanes`.

This has three effects:
1. The suspended subtree is NOT re-rendered until the ping fires
2. Higher-priority updates (like user input) can still render while a lower-priority Transition lane is suspended
3. The retry is targeted — only the Suspense boundary subtree re-renders, not the entire tree

## 15. Data Flow Summary

```
getResource                  getThenable                  useSledge/useSledgeLive
───────────                  ───────────                  ─────────────────────
                           ┌──────────────────┐
                           │   registry Map   │◄── useSledge → use(thenable)
Component ──→ getResource  │   key → Entry    │◄── useSledgeLive → use() + uSES
Throw promise              └──────────────────┘
      │                           │
      ▼                           ▼
throwException         updateResource(key, data)
      │                       │
      ▼                       ▼
SuspenseBoundary       notifyKey(key)
      │                       │
      ▼                       ▼
Offscreen(hidden)      onStoreChange → React re-render
      │                       │
      ▼                       ▼
promise.then(ping)     getSnapshot() → new value
      │
      ▼
Ping → Scheduler → retry render
      │
      ▼
use() → thenable.status === 'fulfilled' → return value
      │
      ▼
Offscreen(visible) → primary content shown
```
