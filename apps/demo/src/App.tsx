import { useState, Suspense } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BasicSuspense } from './examples/BasicSuspense';

type Tab = 'basic' | 'prefetch' | 'stream';

export function App() {
  const [tab, setTab] = useState<Tab>('basic');

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'basic', label: 'Basic Suspense' },
    { id: 'prefetch', label: 'Prefetch' },
    { id: 'stream', label: 'Binary Stream' },
  ];

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>Sledge</h1>
      <p style={{ color: '#666', marginBottom: 24 }}>
        Thenable cache registry for React 19 <code>use()</code> and Fiber Suspense
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '8px 16px',
              background: tab === t.id ? '#0066cc' : '#eee',
              color: tab === t.id ? 'white' : '#333',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontWeight: tab === t.id ? 600 : 400,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorBoundary>
        <Suspense fallback={<div>Loading app...</div>}>
          {tab === 'basic' && <BasicSuspense />}
          {tab === 'prefetch' && <div>Prefetch example</div>}
          {tab === 'stream' && <div>Stream example</div>}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
