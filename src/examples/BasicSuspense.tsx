import { Suspense, useState, useCallback } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SuspenseFallback } from '../components/SuspenseFallback';
import { UserProfile } from '../components/UserProfile';
import { clearCache } from '../lib/sledge-cache';

export function BasicSuspenseExample() {
  const [userId, setUserId] = useState(1);
  const [key, setKey] = useState(0);

  const refresh = useCallback(() => {
    clearCache(`user:${userId}`);
    setKey((k) => k + 1);
  }, [userId]);

  return (
    <div>
      <h2>Basic use() + Suspense</h2>
      <p style={{ fontSize: 13, color: '#666' }}>
        Clicking a user ID triggers a 2s simulated fetch.
        The component suspends via <code>use()</code>, shows fallback, then resolves.
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[1, 2, 3].map((id) => (
          <button key={id} onClick={() => { setUserId(id); setKey((k) => k + 1); }}>
            User {id}
          </button>
        ))}
        <button onClick={refresh}>Refresh</button>
      </div>

      <ErrorBoundary key={key} fallback={(err, reset) => (
        <div style={{ padding: 16, border: '2px solid #e00', borderRadius: 8 }}>
          <p>Failed: {err.message}</p>
          <button onClick={reset}>Retry</button>
        </div>
      )}>
        <Suspense fallback={<SuspenseFallback label="Fetching user..." />}>
          <UserProfile key={key} id={userId} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
