import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

// Toasts (spec 06 section 2, "Feedback"): every action ends in a toast or a chip within 1 s.
export type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

const Ctx = createContext<(text: string, kind?: ToastKind) => void>(() => {});
let nextId = 1;

const KIND_CLASS: Record<ToastKind, string> = {
  success: 'bg-success text-on-success',
  error: 'bg-error text-on-error',
  info: 'bg-surface-dark text-on-surface-dark',
};

export function ToastProvider({ children, durationMs = 4000 }: { children: ReactNode; durationMs?: number }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback(
    (text: string, kind: ToastKind = 'info') => {
      const id = nextId++;
      setToasts((t) => [...t, { id, kind, text }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), durationMs);
    },
    [durationMs],
  );
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="fixed bottom-gutter-lg right-gutter-lg z-50 flex flex-col gap-gutter-sm" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-sm px-gutter-md py-gutter-sm font-body text-body-sm ${KIND_CLASS[t.kind]}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
