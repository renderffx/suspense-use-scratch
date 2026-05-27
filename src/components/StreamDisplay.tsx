import { use, useSyncExternalStore } from 'react';
import { getThenable, subscribeToKey, readCache } from '../lib/sledge-cache';
import { fetchStreamMetadata } from '../lib/sledge-stream';

interface StreamChunk {
  timestamp: number;
  data: Uint8Array;
  checksum: number;
}

export function StreamDisplay({ streamKey }: { streamKey: string }) {
  const thenable = getThenable(`meta:${streamKey}`, fetchStreamMetadata);

  const chunk = useSyncExternalStore(
    (onStoreChange) => subscribeToKey(streamKey, onStoreChange),
    () => readCache<StreamChunk>(streamKey),
    () => undefined,
  );

  const meta = useSyncExternalStore(
    (onStoreChange) => subscribeToKey(`meta:${streamKey}`, onStoreChange),
    () => readCache<{ started: number; label: string }>(`meta:${streamKey}`),
    () => undefined,
  );

  if (meta === undefined) {
    return use(thenable) as never;
  }

  return (
    <div style={{ padding: 16, border: '1px solid #0a0', borderRadius: 8, background: '#f0fff0' }}>
      <h3>Live Stream</h3>
      <p style={{ fontSize: 13, color: '#555' }}>
        {meta.label} — started {new Date(meta.started).toLocaleTimeString()}
      </p>
      {chunk ? (
        <div style={{ fontSize: 12, fontFamily: 'monospace' }}>
          <div>timestamp: {new Date(chunk.timestamp).toLocaleTimeString()}</div>
          <div>length: {chunk.data.length} bytes</div>
          <div>checksum: {chunk.checksum}</div>
        </div>
      ) : (
        <p style={{ fontSize: 13, color: '#aaa' }}>No chunk data yet — start the stream</p>
      )}
    </div>
  );
}
