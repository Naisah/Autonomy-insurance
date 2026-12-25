import { useEffect, useState } from 'react';
import { onSlowChange } from '../api/client';

/**
 * Shown while a request has waited more than a few seconds. On free hosting a server that slept
 * takes up to a minute to answer, and a spinner alone looked like the app had hung.
 */
export function SlowServerNotice() {
  const [slow, setSlow] = useState(false);
  useEffect(() => onSlowChange(setSlow), []);
  if (!slow) return null;
  return (
    <p
      role="status"
      className="fixed inset-x-gutter-md bottom-gutter-md z-50 mx-auto max-w-md rounded-sm bg-secondary-container px-gutter-md py-gutter-sm text-center font-body text-body-sm text-on-secondary-container shadow"
    >
      Still connecting. The server may be starting up, which can take up to a minute.
    </p>
  );
}
