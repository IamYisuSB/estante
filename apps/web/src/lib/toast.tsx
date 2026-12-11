import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useSyncExternalStore } from 'react';

type Toast = { id: number; kind: 'ok' | 'error'; text: string; action?: { label: string; run: () => void } };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(kind: Toast['kind'], text: string, action?: Toast['action']) {
  const id = nextId++;
  toasts = [...toasts, { id, kind, text, action }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 4500);
}

export const toast = {
  ok: (text: string, action?: Toast['action']) => push('ok', text, action),
  error: (err: unknown) => push('error', err instanceof Error ? err.message : String(err)),
};

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
  );
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex items-center gap-2.5 rounded-md bg-night px-3.5 py-2.5 text-[13px] text-white shadow-lg dark:ring-1 dark:ring-white/15"
        >
          {t.kind === 'ok' ? (
            <CheckCircleIcon size={16} className="text-accent" weight="fill" />
          ) : (
            <WarningCircleIcon size={16} className="text-[#ff8a65]" weight="fill" />
          )}
          {t.text}
          {t.action && (
            <button className="ml-1 font-semibold text-accent hover:underline" onClick={t.action.run}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
