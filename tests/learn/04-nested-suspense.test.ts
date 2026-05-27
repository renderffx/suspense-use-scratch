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
      const [a, b] = await Promise.all([fetchTab('x'), fetchTab('y')]);
      expect(a).toBe('x:content:1');
      expect(b).toBe('y:content:2');
    });
  });
});
