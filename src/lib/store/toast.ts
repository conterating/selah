// OWNER: UI/feed agent. In-memory toast queue rendered by <Toaster/>.
import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  /** Set while the exit animation plays (220ms). */
  leaving?: boolean;
}

const EXIT_MS = 220;

let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const EMPTY: readonly Toast[] = [];

function emit() {
  for (const l of listeners) l();
}

export function dismissToast(id: number) {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  if (!toasts.some((x) => x.id === id && !x.leaving)) return;
  toasts = toasts.map((x) => (x.id === id ? { ...x, leaving: true } : x));
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== id);
    emit();
  }, EXIT_MS);
}

/** Show a short status message. Only the latest two stay on screen. */
export function toast(message: string, opts?: { action?: Toast["action"]; durationMs?: number }) {
  const id = nextId++;
  const item: Toast = { id, message, action: opts?.action };
  const live = toasts.filter((x) => !x.leaving);
  const dropped = live.slice(0, Math.max(0, live.length - 1));
  for (const d of dropped) dismissToast(d.id);
  toasts = [...toasts, item];
  timers.set(id, setTimeout(() => dismissToast(id), opts?.durationMs ?? (item.action ? 5000 : 2600)));
  emit();
  return id;
}

export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
    () => EMPTY,
  );
}
