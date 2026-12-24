// OWNER: UI/feed agent.
// A tiny localStorage-backed store for useSyncExternalStore.
//  - SSR-safe: the server snapshot is always `fallback`.
//  - Snapshots are cached per raw string so React sees stable references.
//  - Cross-tab sync through the `storage` event; same-tab sync through our
//    own listener set.
//  - Writes never throw (private mode / quota): the in-memory value still
//    updates for this tab.

export interface PersistedStore<T> {
  key: string;
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
  getServerSnapshot(): T;
}

export function createPersistedStore<T>(
  key: string,
  fallback: T,
  /** Validate/normalize parsed JSON; return fallback-ish value for garbage. */
  normalize: (raw: unknown) => T,
): PersistedStore<T> {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = fallback;
  // Value written while storage is unavailable (kept for this tab only).
  let memory: { value: T } | null = null;

  function read(): T {
    if (typeof window === "undefined") return fallback;
    if (memory) return memory.value;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return cachedValue;
    }
    if (raw === cachedRaw) return cachedValue;
    cachedRaw = raw;
    if (raw == null) {
      cachedValue = fallback;
    } else {
      try {
        cachedValue = normalize(JSON.parse(raw));
      } catch {
        cachedValue = fallback;
      }
    }
    return cachedValue;
  }

  function emit() {
    for (const l of listeners) l();
  }

  function onStorage(e: StorageEvent) {
    if (e.key === key || e.key === null) {
      memory = null;
      emit();
    }
  }

  return {
    key,
    get: read,
    getServerSnapshot: () => fallback,
    set(next) {
      const prev = read();
      const value = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      if (Object.is(value, prev)) return;
      const raw = JSON.stringify(value);
      try {
        window.localStorage.setItem(key, raw);
        memory = null;
        cachedRaw = raw;
        cachedValue = value;
      } catch {
        memory = { value };
      }
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1 && typeof window !== "undefined") {
        window.addEventListener("storage", onStorage);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== "undefined") {
          window.removeEventListener("storage", onStorage);
        }
      };
    },
  };
}
