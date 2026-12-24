// Passage ids and display references. Isomorphic (client + server). OWNER: data agent.
import type { PassageRef } from "@/lib/types";
import { getBook, isBookId, referenceName, type BookId } from "./books";

const ID_RE = /^([1-3]?[A-Z]{2,3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/;

/** Longest passage we accept from a URL/API caller (verses). */
export const MAX_PASSAGE_VERSES = 60;

/** "JHN.3.16" / "PSA.23.1-3" — the curated-list id format. */
export function passageId(ref: PassageRef): string {
  const base = `${ref.book}.${ref.chapter}.${ref.start}`;
  return ref.end > ref.start ? `${base}-${ref.end}` : base;
}

/**
 * Strictly parses a passage id. Returns null for anything malformed, an
 * unknown book, a chapter outside the book, or a reversed/oversized range.
 * (Verse upper bounds depend on the translation and are checked on lookup.)
 */
export function parsePassageId(id: string): PassageRef | null {
  const m = ID_RE.exec(id);
  if (!m || !isBookId(m[1])) return null;
  const ref: PassageRef = {
    book: m[1],
    chapter: Number(m[2]),
    start: Number(m[3]),
    end: Number(m[4] ?? m[3]),
  };
  return isValidRef(ref) ? ref : null;
}

export function isValidChapter(book: string, chapter: number): book is BookId {
  return isBookId(book) && Number.isInteger(chapter) && chapter >= 1 && chapter <= getBook(book).chapters;
}

export function isValidRef(ref: PassageRef): boolean {
  return (
    isValidChapter(ref.book, ref.chapter) &&
    Number.isInteger(ref.start) && Number.isInteger(ref.end) &&
    ref.start >= 1 && ref.end >= ref.start && ref.end - ref.start < MAX_PASSAGE_VERSES
  );
}

/** Copies just the PassageRef fields (drops e.g. CuratedPassage id/themes). */
export function plainRef(ref: PassageRef): PassageRef {
  return { book: ref.book, chapter: ref.chapter, start: ref.start, end: ref.end };
}

/** "John 3:16" or "Psalms 23:1-3". */
export function formatReference(ref: PassageRef): string {
  const verses = ref.start === ref.end ? `${ref.start}` : `${ref.start}-${ref.end}`;
  return `${referenceName(ref.book)} ${ref.chapter}:${verses}`;
}

/** "John 3". */
export function formatChapterReference(book: BookId, chapter: number): string {
  return `${referenceName(book)} ${chapter}`;
}
