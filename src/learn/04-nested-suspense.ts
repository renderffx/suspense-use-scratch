import { createSuspenseBoundary, type SuspenseBoundary } from './02-suspense-boundary';
import { createThenable, use, type Thenable } from './01-use-from-scratch';

export interface TabConfig {
  id: string;
  label: string;
}

export interface NestedSuspenseSystem {
  render(config: RenderConfig): string;
  getSnapshot: () => RenderSnapshot;
}

export interface RenderConfig {
  tabs: Array<TabConfig>;
  activeTab: string;
  renderTabContent: (tabId: string) => string;
}

export interface RenderSnapshot {
  visibleContent: string | null;
  loading: boolean;
  error: unknown | null;
}

export function createNestedSuspenseSystem(): NestedSuspenseSystem {
  let lastVisibleContent: string | null = null;
  let lastError: unknown = null;
  let isLoading = false;

  return {
    render(config: RenderConfig): string {
      const { activeTab, renderTabContent } = config;

      try {
        const content = renderTabContent(activeTab);
        lastVisibleContent = content;
        isLoading = false;
        lastError = null;
        return content;
      } catch (thrown: unknown) {
        const isThenable =
          thrown !== null &&
          typeof thrown === 'object' &&
          'then' in (thrown as Record<string, unknown>);

        if (isThenable) {
          isLoading = true;
          (thrown as Thenable<unknown>).then(
            () => { isLoading = false; },
            (err) => { lastError = err; isLoading = false; },
          );
          throw thrown;
        }

        lastError = thrown;
        isLoading = false;
        throw thrown;
      }
    },

    getSnapshot(): RenderSnapshot {
      return {
        visibleContent: lastVisibleContent,
        loading: isLoading,
        error: lastError,
      };
    },
  };
}

let currentTransition: (() => void) | null = null;

export function startTransition(fn: () => void): void {
  const prev = currentTransition;
  currentTransition = fn;

  try {
    fn();
  } finally {
    if (currentTransition === fn) {
      currentTransition = prev;
    }
  }
}

export function isInTransition(): boolean {
  return currentTransition !== null;
}

export function createTabFetcher(delayMs: number = 100) {
  let callCount = 0;

  return function fetchTabData(tabId: string): Promise<string> {
    callCount++;
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(`${tabId}:content:${callCount}`);
      }, delayMs);
    });
  };
}
