// OWNER: UI/feed agent. Likes and saves: passage ids + timestamps only
// (never verse text, so copyrighted translations are never persisted).
import { useSyncExternalStore } from "react";
import { createPersistedStore } from "./persisted";

/** passage id -> epoch ms when it was liked/saved. */
export type IdTimes = Readonly<Record<string, number>>;

const EMPTY: IdTimes = Object.freeze({});

function normalize(raw: unknown): IdTimes {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return EMPTY;
  const out: Record<string, number> = {};
  for (const [id, t] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof t === "number" && Number.isFinite(t)) out[id] = t;
  }
  return out;
}

export const likesStore = createPersistedStore<IdTimes>("selah:likes", EMPTY, normalize);
export const savesStore = createPersistedStore<IdTimes>("selah:saves", EMPTY, normalize);

function useIdTimes(store: typeof likesStore): IdTimes {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}

export const useLikes = () => useIdTimes(likesStore);
export const useSaves = () => useIdTimes(savesStore);

function setMember(store: typeof likesStore, id: string, on: boolean, at = Date.now()) {
  store.set((prev) => {
    if (on === id in prev) return prev;
    const next = { ...prev };
    if (on) next[id] = at;
    else delete next[id];
    return next;
  });
}

export const setLiked = (id: string, on: boolean) => setMember(likesStore, id, on);
export const setSaved = (id: string, on: boolean, at?: number) => setMember(savesStore, id, on, at);

/** Saved ids, newest first. */
export function sortedSaves(saves: IdTimes): { id: string; savedAt: number }[] {
  return Object.entries(saves)
    .map(([id, savedAt]) => ({ id, savedAt }))
    .sort((a, b) => b.savedAt - a.savedAt);
}
