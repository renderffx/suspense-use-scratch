import { updateResource } from './sledge-cache';

export interface StreamController {
  start: () => void;
  stop: () => void;
  isActive: () => boolean;
}

export function createBinaryStreamSimulator(
  key: string,
  intervalMs: number = 1000,
): StreamController {
  let intervalId: ReturnType<typeof setInterval> | null = null;

  return {
    start() {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        const chunk = new Uint8Array(64);
        for (let i = 0; i < chunk.length; i++) {
          chunk[i] = Math.floor(Math.random() * 256);
        }
        updateResource(key, {
          timestamp: Date.now(),
          data: chunk,
          checksum: Array.from(chunk).reduce((a, b) => (a + b) % 256, 0),
        });
      }, intervalMs);
    },
    stop() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    },
    isActive() {
      return intervalId !== null;
    },
  };
}

let counter = 0;

export function fetchStreamMetadata(): Promise<{ started: number; label: string }> {
  return new Promise((resolve) => {
    const id = ++counter;
    setTimeout(() => {
      resolve({ started: Date.now(), label: `stream-${id}` });
    }, 1500);
  });
}
