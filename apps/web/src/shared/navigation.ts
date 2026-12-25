import { useEffect, useState } from 'react';

// Minimal history-based navigation (no router dependency).
const EVENT = 'app:navigate';

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) window.history.replaceState({}, '', to);
  else window.history.pushState({}, '', to);
  window.dispatchEvent(new Event(EVENT));
}

export function usePathname(): string {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener(EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return path;
}

// Pages with unsaved entries (the claim form) register a message. Following an in-app link asks
// first, and reloading or closing the tab gets the browser's own "Leave site?" prompt. Typed
// claims used to vanish without a word when the client clicked another menu item.
const leaveGuards = new Set<string>();

export function confirmLeave(): boolean {
  for (const message of leaveGuards) if (!window.confirm(message)) return false;
  return true;
}

export function useLeaveGuard(message: string | null): void {
  useEffect(() => {
    if (!message) return;
    leaveGuards.add(message);
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      leaveGuards.delete(message);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [message]);
}
