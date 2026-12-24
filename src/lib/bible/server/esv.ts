// SERVER ONLY. Crossway ESV API adapter (https://api.esv.org/docs/passage-text/). OWNER: data agent.
// Off unless ESV_API_KEY is set. Auth: `Authorization: Token <key>`.
// Terms that shape this adapter:
//  - cache at most 500 verses in total -> we keep NO server cache and send
//    `private, no-store` so neither CDN, browser nor service worker stores text;
//  - "(ESV)" with each quotation + a link to www.esv.org -> TranslationInfo
//    attribution "(ESV)" / attributionUrl (shown by the UI next to the text);
//  - the ESV text may not be processed by AI systems: never call this API from
//    tests or tooling; parsing is covered by a synthetic fixture only.
// Verse numbers are requested so the text can be split per verse; the
// short-copyright suffix is off because the card shows the attribution itself.
import { getBook, type BookId } from "@/lib/bible/books";
import { formatChapterReference, formatReference, passageId, plainRef } from "@/lib/bible/refs";
import type { PassageRef } from "@/lib/types";
import {
  checkVerses, env, mapLimit, splitBracketedVerses, upstreamFetch, UpstreamError,
  type AdapterContext, type RemoteAdapter,
} from "./common";

const ENDPOINT = "https://api.esv.org/v3/passage/text/";
const OPTIONS = {
  "include-passage-references": "false",
  "include-verse-numbers": "true",
  "include-first-verse-numbers": "true",
  "include-footnotes": "false",
  "include-footnote-body": "false",
  "include-headings": "false",
  "include-short-copyright": "false",
  "include-copyright": "false",
  "include-passage-horizontal-lines": "false",
  "include-heading-horizontal-lines": "false",
  "include-selahs": "true",
  "indent-paragraphs": "0",
  "indent-poetry": "false",
  "indent-declares": "0",
  "indent-psalm-doxology": "0",
  "line-length": "0",
};
/** Book names the ESV query parser spells differently from books.ts. */
const ESV_NAMES: Record<string, string> = { SNG: "Song of Solomon" };

export function esvQuery(book: BookId, chapter: number, start?: number, end?: number): string {
  const name = ESV_NAMES[book] ?? getBook(book).name;
  if (start === undefined) return `${name} ${chapter}`;
  return `${name} ${chapter}:${end !== undefined && end > start ? `${start}-${end}` : start}`;
}

/** Parses an ESV /v3/passage/text/ JSON body into verses (exported for fixture tests). */
export function parseEsvBody(body: unknown, start: number, end: number, what: string) {
  const passages = (body as { passages?: unknown })?.passages;
  if (!Array.isArray(passages)) throw new UpstreamError("Unexpected provider response", 502);
  const text = passages.filter((p): p is string => typeof p === "string").join(" ");
  return checkVerses(splitBracketedVerses(text), start, end, what);
}

async function query(q: string, ctx: AdapterContext<"esv">): Promise<unknown> {
  const url = `${ENDPOINT}?${new URLSearchParams({ q, ...OPTIONS })}`;
  const res = await upstreamFetch(url, {
    headers: { authorization: `Token ${ctx.creds.key}`, accept: "application/json" },
    signal: ctx.signal,
  });
  return res.json();
}

export const esvAdapter: RemoteAdapter<"esv"> = {
  credentials() {
    const key = env("ESV_API_KEY");
    return key ? { key } : null;
  },
  cacheControl: "private, no-store",

  getPassages(refs, ctx) {
    return mapLimit(refs, 4, async (ref: PassageRef) => {
      const body = await query(esvQuery(ref.book, ref.chapter, ref.start, ref.end), ctx);
      return {
        ref: plainRef(ref), translation: ctx.config.id, reference: formatReference(ref),
        verses: parseEsvBody(body, ref.start, ref.end, passageId(ref)),
        ...(ctx.config.copyright ? { copyright: ctx.config.copyright } : {}),
      };
    });
  },

  async getChapter(book, chapter, ctx) {
    const body = await query(esvQuery(book, chapter), ctx);
    return {
      book, chapter, translation: ctx.config.id, reference: formatChapterReference(book, chapter),
      verses: parseEsvBody(body, 1, 999, `${book}.${chapter}`),
      ...(ctx.config.copyright ? { copyright: ctx.config.copyright } : {}),
    };
  },
};
