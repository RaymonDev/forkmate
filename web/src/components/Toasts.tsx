import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitBranch, Info, X } from 'lucide-react';

export type ToastKind = 'info' | 'success' | 'error' | 'branch';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

export type Notify = (kind: ToastKind, text: string) => void;

const ICONS = {
  info: Info,
  success: CheckCircle2,
  error: AlertTriangle,
  branch: GitBranch,
};

export function useToasts(): { toasts: Toast[]; notify: Notify; dismiss: (id: number) => void } {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const notify = useCallback<Notify>(
    (kind, text) => {
      const id = ++seq.current;
      // Keep at most 3 on screen; drop exact duplicates that are already showing.
      setToasts((list) => [...list.filter((t) => t.text !== text).slice(-2), { id, kind, text }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3600),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => clearTimeout(t));
  }, []);

  return { toasts, notify, dismiss };
}

export function ToastViewport({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toast-viewport" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.kind];
        return (
          <div key={t.id} className={`toast ${t.kind}`}>
            <Icon size={15} className="toast-icon" />
            <span>{t.text}</span>
            <button className="toast-close" onClick={() => onDismiss(t.id)} aria-label="Dismiss">
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
