// Shared domain types. OWNER: integrator. Do not change shapes without
// coordinating; add new optional fields if you must.
import type { BookId } from "./bible/books";

export const THEMES = [
  "hope", "peace", "love", "faith", "courage", "strength", "wisdom",
  "comfort", "joy", "gratitude", "forgiveness", "grace", "trust",
  "guidance", "rest", "praise", "prayer", "purpose", "humility",
  "patience", "provision", "salvation", "creation", "justice",
] as const;
export type Theme = (typeof THEMES)[number];

/** A contiguous run of verses inside one chapter. */
export interface PassageRef {
  book: BookId;
  chapter: number;
  start: number;
  /** Inclusive. Equal to start for a single verse. */
  end: number;
}

/** One entry of the curated feed list (references only, no text). */
export interface CuratedPassage extends PassageRef {
  /** Stable id, "JHN.3.16" or "PSA.23.1-3". */
  id: string;
  themes: Theme[];
}

export type TranslationId = string; // "kjv" | "web" | "asv" | remote ids

export interface TranslationInfo {
  id: TranslationId;
  /** Short label shown on cards, e.g. "KJV". */
  abbreviation: string;
  name: string;
  license: "public-domain" | "copyrighted";
  /** Works with no network after first load. Only public-domain may be true. */
  offline: boolean;
  /** Short attribution line to display when required (copyrighted). */
  attribution?: string;
  attributionUrl?: string;
  /** Full copyright notice for the /copyright page (copyrighted translations). */
  copyright?: string;
  /** Served through API.Bible: the /copyright page must cite and link https://api.bible. */
  viaApiBible?: boolean;
}

export interface VerseText {
  verse: number;
  text: string;
}

export interface PassageText {
  ref: PassageRef;
  translation: TranslationId;
  /** Display reference, e.g. "John 3:16" or "Psalms 23:1-3". */
  reference: string;
  verses: VerseText[];
  /** Copyright/attribution text that must be shown with this passage, if any. */
  copyright?: string;
  /** API.Bible FUMS token; report via trackDisplay() each time it's shown. */
  fumsToken?: string;
}

export interface ChapterText {
  book: BookId;
  chapter: number;
  translation: TranslationId;
  reference: string; // "John 3"
  verses: VerseText[];
  copyright?: string;
  fumsToken?: string;
}
