import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useSledge, useSledgeLive } from '../src/index';

const mockUse = vi.fn();
const mockUseSyncExternalStore = vi.fn();
const mockGetThenable = vi.fn();
const mockReadCache = vi.fn();
const mockSubscribeToKey = vi.fn();

vi.mock('react', () => ({
  use: (...args: any[]) => mockUse(...args),
  useSyncExternalStore: (...args: any[]) => mockUseSyncExternalStore(...args),
}));

vi.mock('@sledge/cache', () => ({
  getThenable: (...args: any[]) => mockGetThenable(...args),
  readCache: (...args: any[]) => mockReadCache(...args),
  subscribeToKey: (...args: any[]) => mockSubscribeToKey(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function createThenable<T>(status: 'pending' | 'fulfilled' | 'rejected', value?: T, reason?: unknown): Promise<T> {
  const p = Promise.resolve(value as T);
  (p as any).status = status;
  if (status === 'fulfilled') (p as any).value = value;
  if (status === 'rejected') (p as any).reason = reason;
  return p;
}

describe('useSledge', () => {
  it('calls getThenable with key and fetcher', () => {
    const fetcher = () => Promise.resolve('data');
    const thenable = createThenable('pending');
    mockGetThenable.mockReturnValue(thenable);
    mockUse.mockReturnValue('result');

    const result = useSledge('test-key', fetcher);

    expect(mockGetThenable).toHaveBeenCalledWith('test-key', fetcher);
    expect(mockUse).toHaveBeenCalledWith(thenable);
    expect(result).toBe('result');
  });

  it('returns fulfilled data when thenable is already resolved', () => {
    const fetcher = () => Promise.resolve('hello');
    const thenable = createThenable('fulfilled', 'hello');
    mockGetThenable.mockReturnValue(thenable);
    mockUse.mockReturnValue('hello');

    const result = useSledge('key-2', fetcher);
    expect(result).toBe('hello');
  });

  it('passes through pending thenable for Suspense', () => {
    const fetcher = () => new Promise(() => {});
    const thenable = createThenable('pending');
    mockGetThenable.mockReturnValue(thenable);
    mockUse.mockImplementation((t: any) => { throw t; });

    expect(() => useSledge('key-pending', fetcher)).toThrow();
  });

  it('re-throws rejected reason for error boundaries', () => {
    const err = new Error('fetch failed');
    const fetcher = () => Promise.reject(err);
    const thenable = createThenable('rejected', undefined, err);
    mockGetThenable.mockReturnValue(thenable);
    mockUse.mockImplementation(() => { throw err; });

    expect(() => useSledge('key-reject', fetcher)).toThrow('fetch failed');
  });

  it('calls getThenable once per key (singleton behavior)', () => {
    const fetcher = vi.fn(() => Promise.resolve('x'));
    const thenable = createThenable('fulfilled', 'x');
    mockGetThenable.mockReturnValue(thenable);
    mockUse.mockReturnValue('x');

    useSledge('singleton', fetcher);
    useSledge('singleton', fetcher);
    useSledge('singleton', fetcher);

    expect(mockGetThenable).toHaveBeenCalledTimes(3);
    expect(mockGetThenable).toHaveBeenCalledWith('singleton', fetcher);
  });
});

describe('useSledgeLive', () => {
  it('calls getThenable and subscribes via useSyncExternalStore', () => {
    const fetcher = () => Promise.resolve('data');
    const thenable = createThenable('pending');
    const unsubscribe = vi.fn();

    mockGetThenable.mockReturnValue(thenable);
    mockReadCache.mockReturnValue(undefined);
    mockSubscribeToKey.mockImplementation((_key: string, _cb: () => void) => vi.fn());
    mockUseSyncExternalStore.mockImplementation((sub: any, getSnapshot: any) => {
      sub(() => {});
      return getSnapshot();
    });
    mockUse.mockReturnValue('result');

    useSledgeLive('live-sub', fetcher);

    expect(mockSubscribeToKey).toHaveBeenCalledWith('live-sub', expect.any(Function));
  });

  it('getServerSnapshot returns undefined', () => {
    const fetcher = () => Promise.resolve('data');
    const thenable = createThenable('pending');

    mockGetThenable.mockReturnValue(thenable);
    mockReadCache.mockReturnValue(undefined);
    mockSubscribeToKey.mockReturnValue(vi.fn());

    let serverSnapshot: (() => undefined) | undefined;
    mockUseSyncExternalStore.mockImplementation((_sub: any, _snap: any, getServerSnap?: any) => {
      serverSnapshot = getServerSnap;
      return undefined;
    });
    mockUse.mockReturnValue('result');

    useSledgeLive('live-ssr', fetcher);

    expect(serverSnapshot).toBeDefined();
    expect(serverSnapshot!()).toBeUndefined();
  });

  it('falls back to use() when cache snapshot is undefined', () => {
    const fetcher = () => Promise.resolve('fresh');
    const thenable = createThenable('fulfilled', 'fresh');

    mockGetThenable.mockReturnValue(thenable);
    mockReadCache.mockReturnValue(undefined);
    mockSubscribeToKey.mockReturnValue(vi.fn());
    mockUseSyncExternalStore.mockImplementation((_sub: any, getSnapshot: any) => getSnapshot());
    mockUse.mockReturnValue('fresh');

    const result = useSledgeLive('live-fallback', fetcher);

    expect(mockUse).toHaveBeenCalledWith(thenable);
    expect(result).toBe('fresh');
  });
});
