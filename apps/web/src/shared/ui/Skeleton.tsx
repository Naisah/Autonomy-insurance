import { useEffect, useState } from 'react';

// Skeleton for lists and cards when a call takes over 1 second (spec 06 section 2, "Loading").
export function Skeleton({ lines = 3, delayMs = 1000 }: { lines?: number; delayMs?: number }) {
  const [visible, setVisible] = useState(delayMs === 0);
  useEffect(() => {
    if (delayMs === 0) return;
    const t = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);
  if (!visible) return null;
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-gutter-sm">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-gutter-lg animate-pulse rounded-sm bg-outline" />
      ))}
    </div>
  );
}
