import { useState, useRef, useCallback } from 'react';
import { clearCache } from '../lib/sledge-cache';
import { createBinaryStreamSimulator, type StreamController } from '../lib/sledge-stream';

const STREAM_KEY = 'binary-1';

export function StreamControls() {
  const [active, setActive] = useState(false);
  const ctrl = useRef<StreamController | null>(null);

  const handleStart = useCallback(() => {
    if (ctrl.current?.isActive()) return;
    const s = createBinaryStreamSimulator(STREAM_KEY, 300);
    s.start();
    ctrl.current = s;
    setActive(true);
  }, []);

  const handleStop = useCallback(() => {
    ctrl.current?.stop();
    setActive(false);
  }, []);

  const handleReset = useCallback(() => {
    handleStop();
    clearCache(STREAM_KEY);
    clearCache(`meta:${STREAM_KEY}`);
    ctrl.current = null;
  }, [handleStop]);

  return (
    <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
      <button onClick={handleStart} disabled={active}>
        Start stream
      </button>
      <button onClick={handleStop} disabled={!active}>
        Stop stream
      </button>
      <button onClick={handleReset}>
        Reset
      </button>
    </div>
  );
}
