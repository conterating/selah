// OWNER: UI/feed agent.
// Client cache of passage text keyed by translation + passage id, filled in
// batches through getPassages() with AbortSignal. Components read it with
// useSyncExternalStore; snapshots are stable object references, so only the
// cards whose text actually changed re-render.
import { useSyncExternalStore } from "react";
import { getPassages } from "@/lib/bible";
import type { PassageRef, PassageText, TranslationId } from "@/lib/types";

const ready = new Map<string, PassageText>();
/** Latest text for an id in any translation: shown while a switch loads. */
const latestById = new Map<string, PassageText>();
const failed = new Set<string>();
const inflight = new Set<string>();
const batches = new Set<{ keys: string[]; controller: AbortController }>();
const listeners = new Set<() => void>();

const keyOf = (tid: TranslationId, id: string) => `${tid}|${id}`;

function emit() {
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export interface LoadItem extends PassageRef {
  id: string;
}

/**
 * Ensures text for `items` in `tid` is loaded or loading. Batches that no
 * longer contain anything in `keep` (ids still wanted) are aborted.
 */
export function prefetchPassages(items: readonly LoadItem[], tid: TranslationId, keep?: Iterable<string>) {
  if (keep) {
    const keepKeys = new Set<string>();
    for (const id of keep) keepKeys.add(keyOf(tid, id));
    for (const b of batches) {
      if (!b.keys.some((k) => keepKeys.has(k))) b.controller.abort();
    }
  }
  const todo = items.filter((p) => {
    const k = keyOf(tid, p.id);
    return !ready.has(k) && !inflight.has(k) && !failed.has(k);
  });
  if (todo.length === 0) return;
  const keys = todo.map((p) => keyOf(tid, p.id));
  const controller = new AbortController();
  const batch = { keys, controller };
  batches.add(batch);
  for (const k of keys) inflight.add(k);
  const refs: PassageRef[] = todo.map(({ book, chapter, start, end }) => ({ book, chapter, start, end }));
  getPassages(refs, tid, { signal: controller.signal })
    .then((texts) => {
      if (controller.signal.aborted) return;
      texts.forEach((t, i) => {
        if (!t) return;
        ready.set(keys[i], t);
        latestById.set(todo[i].id, t);
      });
    })
    .catch(() => {
      if (controller.signal.aborted) return;
      for (const k of keys) failed.add(k);
    })
    .finally(() => {
      batches.delete(batch);
      for (const k of keys) inflight.delete(k);
      emit();
    });
}

/** Clears a failure so the next prefetch (or this call) retries. */
export function retryPassage(item: LoadItem, tid: TranslationId) {
  failed.delete(keyOf(tid, item.id));
  prefetchPassages([item], tid);
  emit();
}

export type TextState =
  | { kind: "ready"; text: PassageText }
  /** Text in another translation, shown while the requested one loads. */
  | { kind: "stale"; text: PassageText }
  | { kind: "loading" }
  | { kind: "error" };

const LOADING: TextState = { kind: "loading" };
const ERROR: TextState = { kind: "error" };
const stateCache = new WeakMap<PassageText, { ready: TextState; stale: TextState }>();

function wrap(text: PassageText, kind: "ready" | "stale"): TextState {
  let s = stateCache.get(text);
  if (!s) {
    s = { ready: { kind: "ready", text }, stale: { kind: "stale", text } };
    stateCache.set(text, s);
  }
  return s[kind];
}

export function getTextState(id: string, tid: TranslationId): TextState {
  const k = keyOf(tid, id);
  const t = ready.get(k);
  if (t) return wrap(t, "ready");
  if (failed.has(k)) return ERROR;
  const other = latestById.get(id);
  return other ? wrap(other, "stale") : LOADING;
}

export function usePassageText(id: string, tid: TranslationId): TextState {
  return useSyncExternalStore(
    subscribe,
    () => getTextState(id, tid),
    () => LOADING,
  );
}
