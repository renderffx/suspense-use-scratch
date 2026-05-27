import { Suspense } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SuspenseFallback } from '../components/SuspenseFallback';
import { StreamDisplay } from '../components/StreamDisplay';
import { StreamControls } from '../components/StreamControls';

const STREAM_KEY = 'binary-1';

export function BinaryStreamExample() {
  return (
    <div>
      <h2>Binary Stream — useSledgeLive</h2>
      <p style={{ fontSize: 13, color: '#666' }}>
        Simulates a realtime binary stream. Uses <code>useSledgeLive</code> which combines
        <code> use()</code> for initial Suspense and <code>useSyncExternalStore</code> for live updates.
        Start the stream, watch chunks arrive in real-time.
      </p>

      <StreamControls />

      <ErrorBoundary>
        <Suspense fallback={<SuspenseFallback label="Connecting to stream..." />}>
          <StreamDisplay streamKey={STREAM_KEY} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
