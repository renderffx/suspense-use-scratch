import { Suspense, useState, useCallback } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SuspenseFallback } from '../components/SuspenseFallback';
import { useSledge } from '../lib/sledge-hooks';
import { clearCache, getThenable } from '../lib/sledge-cache';

interface Data {
  value: string;
}

let callId = 0;

function fetchDelayed(): Promise<Data> {
  const id = ++callId;
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({ value: `Prefetched result #${id} at ${new Date().toLocaleTimeString()}` });
    }, 1000);
  });
}

function PrefetchedContent() {
  const data = useSledge('prefetch-demo', fetchDelayed);
  return (
    <div style={{ padding: 16, border: '1px solid #08f', borderRadius: 8 }}>
      <p>{data.value}</p>
    </div>
  );
}

export function PrefetchExample() {
  const [prefetched, setPrefetched] = useState(false);
  const [key, setKey] = useState(0);

  const preload = useCallback(() => {
    getThenable('prefetch-demo', fetchDelayed);
    setPrefetched(true);
  }, []);

  const reset = useCallback(() => {
    clearCache('prefetch-demo');
    setPrefetched(false);
    setKey((k) => k + 1);
  }, []);

  return (
    <div>
      <h2>Prefetching</h2>
      <p style={{ fontSize: 13, color: '#666' }}>
        Clicking "Prefetch" calls <code>getThenable</code> before render, populating the cache.
        When the component mounts, <code>useSledge</code> → <code>use()</code> reads the pre-resolved
        value synchronously — no Suspense fallback flash.
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button onClick={preload} disabled={prefetched}>
          Prefetch
        </button>
        <button onClick={reset}>Reset</button>
      </div>

      {prefetched && (
        <ErrorBoundary key={key}>
          <Suspense fallback={<SuspenseFallback label="Loading..." />}>
            <PrefetchedContent key={key} />
          </Suspense>
        </ErrorBoundary>
      )}

      {!prefetched && (
        <p style={{ color: '#aaa', fontStyle: 'italic' }}>Click "Prefetch" to start...</p>
      )}
    </div>
  );
}
