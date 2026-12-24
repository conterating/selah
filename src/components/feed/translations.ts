// OWNER: UI/feed agent. Cached listTranslations() for client components.
import { useSyncExternalStore } from "react";
import { listTranslations } from "@/lib/bible";
import type { TranslationId, TranslationInfo } from "@/lib/types";

let list: readonly TranslationInfo[] | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
const EMPTY: readonly TranslationInfo[] = [];

function load() {
  if (pending) return;
  pending = listTranslations()
    .then((l) => {
      list = l;
    })
    .catch(() => {
      list = null;
      pending = null; // allow a retry on next subscribe
    })
    .finally(() => {
      for (const fn of listeners) fn();
    });
}

function subscribe(l: () => void) {
  listeners.add(l);
  load();
  return () => {
    listeners.delete(l);
  };
}

export function useTranslations(): readonly TranslationInfo[] {
  return useSyncExternalStore(subscribe, () => list ?? EMPTY, () => EMPTY);
}

export function abbreviationOf(list: readonly TranslationInfo[], tid: TranslationId): string {
  return list.find((t) => t.id === tid)?.abbreviation ?? tid.toUpperCase();
}

export function infoOf(list: readonly TranslationInfo[], tid: TranslationId): TranslationInfo | undefined {
  return list.find((t) => t.id === tid);
}
