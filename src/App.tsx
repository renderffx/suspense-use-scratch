import { useState } from 'react';
import { BasicSuspenseExample } from './examples/BasicSuspense';
import { BinaryStreamExample } from './examples/BinaryStream';
import { PrefetchExample } from './examples/PrefetchExample';

type Tab = 'basic' | 'stream' | 'prefetch';

const TABS: { id: Tab; label: string }[] = [
  { id: 'basic', label: 'use() + Suspense' },
  { id: 'stream', label: 'Binary Stream' },
  { id: 'prefetch', label: 'Prefetching' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('basic');

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 24, marginBottom: 4 }}>Sledge</h1>
      <p style={{ fontSize: 13, color: '#888', marginTop: 0, marginBottom: 24 }}>
        React 19 <code>use()</code> + Suspense cache registry — deep Fiber integration
      </p>

      <div style={{ display: 'flex', gap: 4, marginBottom: 24, borderBottom: '1px solid #ddd', paddingBottom: 8 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '6px 16px',
              border: 'none',
              borderRadius: 6,
              background: tab === t.id ? '#e0e0e0' : 'transparent',
              cursor: 'pointer',
              fontWeight: tab === t.id ? 600 : 400,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'basic' && <BasicSuspenseExample />}
      {tab === 'stream' && <BinaryStreamExample />}
      {tab === 'prefetch' && <PrefetchExample />}
    </div>
  );
}
