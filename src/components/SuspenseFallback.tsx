import type { CSSProperties } from 'react';

const style: CSSProperties = {
  padding: 24,
  borderRadius: 8,
  background: '#f5f5f5',
  color: '#888',
  fontSize: 14,
};

export function SuspenseFallback({ label = 'Loading...' }: { label?: string }) {
  return <div style={style}>{label}</div>;
}
