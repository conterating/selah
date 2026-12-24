// OWNER: UI/feed agent. Lookup helpers over the curated list.
import { PASSAGES } from "@/data/passages";
import { getBook, isBookId } from "@/lib/bible/books";
import type { CuratedPassage, PassageRef, Theme } from "@/lib/types";

export interface FeedPassage extends PassageRef {
  id: string;
}

const BY_ID = new Map<string, CuratedPassage>(PASSAGES.map((p) => [p.id, p]));

/**
 * Resolves a passage id. Curated ids resolve from the list; any other
 * well-formed "BOOK.CH.V" / "BOOK.CH.V1-V2" id (e.g. from a shared link to a
 * passage that left the curated list) is parsed and bounds-checked.
 */
export function resolvePassage(id: string | null | undefined): FeedPassage | null {
  if (!id) return null;
  const curated = BY_ID.get(id);
  if (curated) return curated;
  const m = /^([1-3]?[A-Z]{2,3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/.exec(id);
  if (!m || !isBookId(m[1])) return null;
  const chapter = Number(m[2]);
  const start = Number(m[3]);
  const end = m[4] ? Number(m[4]) : start;
  if (chapter < 1 || chapter > getBook(m[1]).chapters) return null;
  if (start < 1 || end < start || end - start > 9) return null;
  return { id, book: m[1], chapter, start, end };
}

export function poolFor(filter: Theme | null): string[] {
  return (filter ? PASSAGES.filter((p) => p.themes.includes(filter)) : PASSAGES).map((p) => p.id);
}

/** FNV-1a; stable per id, used for the per-card background. */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Number of curated background "hours" defined in globals.css (.hour-0 … .hour-7). */
export const HOUR_COUNT = 8;
export const hourFor = (id: string) => hashId(id) % HOUR_COUNT;
