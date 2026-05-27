import { describe, it, expect, vi } from 'vitest';
import {
  createNestedSuspenseSystem,
  startTransition,
  isInTransition,
  createTabFetcher,
} from '../../src/learn/04-nested-suspense';
import { createThenable, use } from '../../src/learn/01-use-from-scratch';

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('nested Suspense simulation', () => {
  describe('basic rendering', () => {
    it('returns content from render', () => {
      const system = createNestedSuspenseSystem();
      const result = system.render({
        tabs: [{ id: 'a', label: 'A' }],
        activeTab: 'a',
        renderTabContent: () => 'hello',
      });
      expect(result).toBe('hello');
    });

    it('snapshot captures visible content', () => {
      const system = createNestedSuspenseSystem();
      system.render({
        tabs: [{ id: 'a', label: 'A' }],
        activeTab: 'a',
        renderTabContent: () => 'stored',
      });
      const snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('stored');
      expect(snap.loading).toBe(false);
      expect(snap.error).toBeNull();
    });

    it('throws when tab suspends', () => {
      const system = createNestedSuspenseSystem();
      const thenable = createThenable<string>(() => {});

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }],
          activeTab: 'a',
          renderTabContent: () => use(thenable),
        });
      }).toThrow();

      const snap = system.getSnapshot();
      expect(snap.loading).toBe(true);
    });

    it('stores last visible content during suspend', () => {
      const system = createNestedSuspenseSystem();
      const thenable = createThenable<string>(() => {});

      system.render({
        tabs: [{ id: 'a', label: 'A' }],
        activeTab: 'a',
        renderTabContent: () => 'before suspend',
      });

      expect(() => {
        system.render({
          tabs: [{ id: 'b', label: 'B' }],
          activeTab: 'b',
          renderTabContent: () => use(thenable),
        });
      }).toThrow();

      const snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('before suspend');
      expect(snap.loading).toBe(true);
    });
  });

  describe('async resolution', () => {
    it('updates content after thenable resolves', async () => {
      const system = createNestedSuspenseSystem();
      let resolve: (v: string) => void;
      const thenable = createThenable<string>((r) => { resolve = r; });

      system.render({
        tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        activeTab: 'a',
        renderTabContent: () => 'tab a content',
      });

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
          activeTab: 'b',
          renderTabContent: (id) => {
            if (id === 'b') return use(thenable);
            return 'tab a content';
          },
        });
      }).toThrow();

      resolve!('tab b loaded');
      await delay(10);

      const result = system.render({
        tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        activeTab: 'b',
        renderTabContent: (id) => {
          if (id === 'b') return use(thenable);
          return 'tab a content';
        },
      });

      expect(result).toBe('tab b loaded');
      const snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('tab b loaded');
      expect(snap.loading).toBe(false);
    });
  });

  describe('startTransition', () => {
    it('tracks transition context', () => {
      let inside = false;
      startTransition(() => {
        inside = isInTransition();
      });
      expect(inside).toBe(true);
    });

    it('is false outside transition', () => {
      expect(isInTransition()).toBe(false);
    });

    it('nested transitions restore parent context', () => {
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
  });

  describe('tab fetcher', () => {
    it('creates async data for tab ids', async () => {
      const fetchTab = createTabFetcher(10);
      const p = fetchTab('tab-x');
      const result = await p;
      expect(result).toBe('tab-x:content:1');
    });

    it('increments call count on each fetch', async () => {
      const fetchTab = createTabFetcher(10);
      const a = await fetchTab('x');
      const b = await fetchTab('y');
      expect(a).toBe('x:content:1');
      expect(b).toBe('y:content:2');
    });
  });

  describe('robustness', () => {
    it('ignores stale thenable resolutions after re-render succeeds', async () => {
      const system = createNestedSuspenseSystem();
      let resolveA: (v: string) => void;
      const thenableA = createThenable<string>((r) => { resolveA = r; });

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
          activeTab: 'a',
          renderTabContent: () => use(thenableA),
        });
      }).toThrow();

      system.render({
        tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        activeTab: 'b',
        renderTabContent: () => 'tab b quick',
      });

      resolveA!('stale value');
      await delay(10);

      const snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('tab b quick');
      expect(snap.loading).toBe(false);
    });

    it('ignores stale thenable rejections after re-render', async () => {
      const system = createNestedSuspenseSystem();
      let rejectA: (err: unknown) => void;
      const thenableA = createThenable<string>((_, rj) => { rejectA = rj; });

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
          activeTab: 'a',
          renderTabContent: () => use(thenableA),
        });
      }).toThrow();

      system.render({
        tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        activeTab: 'b',
        renderTabContent: () => 'tab b fine',
      });

      rejectA!(new Error('stale error'));
      await delay(10);

      const snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('tab b fine');
      expect(snap.loading).toBe(false);
      expect(snap.error).toBeNull();
    });

    it('recovers after error on next render', () => {
      const system = createNestedSuspenseSystem();

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }],
          activeTab: 'a',
          renderTabContent: () => { throw new Error('fail'); },
        });
      }).toThrow();

      let snap = system.getSnapshot();
      expect(snap.error).toBeInstanceOf(Error);

      const result = system.render({
        tabs: [{ id: 'a', label: 'A' }],
        activeTab: 'a',
        renderTabContent: () => 'recovered',
      });

      expect(result).toBe('recovered');
      snap = system.getSnapshot();
      expect(snap.visibleContent).toBe('recovered');
      expect(snap.error).toBeNull();
    });

    it('handles sequential suspends with different thenables', async () => {
      const system = createNestedSuspenseSystem();
      let resolve1: (v: string) => void;
      let resolve2: (v: string) => void;
      const t1 = createThenable<string>((r) => { resolve1 = r; });
      const t2 = createThenable<string>((r) => { resolve2 = r; });

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
          activeTab: 'a',
          renderTabContent: () => use(t1),
        });
      }).toThrow();
      expect(system.getSnapshot().loading).toBe(true);

      resolve1!('first');
      await delay(10);
      expect(system.getSnapshot().loading).toBe(false);

      const firstResult = system.render({
        tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        activeTab: 'a',
        renderTabContent: (id) => {
          if (id === 'a') return use(t1);
          return '';
        },
      });
      expect(firstResult).toBe('first');

      expect(() => {
        system.render({
          tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
          activeTab: 'b',
          renderTabContent: () => use(t2),
        });
      }).toThrow();
      expect(system.getSnapshot().loading).toBe(true);

      resolve2!('second');
      await delay(10);
      expect(system.getSnapshot().loading).toBe(false);
    });
  });
});
