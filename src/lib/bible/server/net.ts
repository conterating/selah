// SERVER ONLY. NET Bible adapter via labs.bible.org (keyless). OWNER: data agent.
// OFF unless ENABLE_NET_BIBLE=1: the API's own terms page could not be read,
// so this is best-effort. NET quoting terms require "(NET)" hyperlinked to
// http://netbible.org (TranslationInfo attribution) and the notice in
// `copyright`. Request: GET https://labs.bible.org/api/?passage=John+3:16-17&type=json
// -> [{ bookname, chapter, verse, text }]. Note NET puts Psalm titles inside v1.
import { getBook, type BookId } from "@/lib/bible/books";
import { formatChapterReference, formatReference, passageId, plainRef } from "@/lib/bible/refs";
import type { PassageRef, VerseText } from "@/lib/types";
import {
  checkVerses, cleanText, env, mapLimit, upstreamFetch, UpstreamError,
  type AdapterContext, type RemoteAdapter,
} from "./common";

const ENDPOINT = "https://labs.bible.org/api/";

/** Parses a labs.bible.org JSON body for one chapter (exported for fixture tests). */
export function parseNetBody(body: unknown, chapter: number, start: number, end: number, what: string): VerseText[] {
  if (!Array.isArray(body)) throw new UpstreamError("Unexpected provider response", 502);
  const verses: VerseText[] = [];
  for (const row of body as Record<string, unknown>[]) {
    if (Number(row?.chapter) !== chapter) continue;
    const verse = Number(row.verse);
    const text = typeof row.text === "string" ? cleanText(row.text) : "";
    if (Number.isInteger(verse) && text) verses.push({ verse, text });
  }
  return checkVerses(verses, start, end, what);
}

async function query(passage: string, ctx: AdapterContext<"net">): Promise<unknown> {
  const url = `${ENDPOINT}?${new URLSearchParams({ passage, type: "json", formatting: "plain" })}`;
  const res = await upstreamFetch(url, { headers: { accept: "application/json" }, signal: ctx.signal });
  try {
    return JSON.parse(await res.text()); // served as application/x-javascript
  } catch {
    throw new UpstreamError("Unexpected provider response", 502);
  }
}

const name = (book: BookId) => getBook(book).name;

export const netAdapter: RemoteAdapter<"net"> = {
  credentials() {
    return env("ENABLE_NET_BIBLE") === "1" ? {} : null;
  },
  // Quoting is permitted; caching terms unverified -> modest CDN/browser cache.
  cacheControl: "public, max-age=3600, s-maxage=86400",

  getPassages(refs, ctx) {
    return mapLimit(refs, 4, async (ref: PassageRef) => {
      const range = ref.end > ref.start ? `${ref.start}-${ref.end}` : `${ref.start}`;
      const body = await query(`${name(ref.book)} ${ref.chapter}:${range}`, ctx);
      return {
        ref: plainRef(ref), translation: ctx.config.id, reference: formatReference(ref),
        verses: parseNetBody(body, ref.chapter, ref.start, ref.end, passageId(ref)),
        ...(ctx.config.copyright ? { copyright: ctx.config.copyright } : {}),
      };
    });
  },

  async getChapter(book, chapter, ctx) {
    const body = await query(`${name(book)} ${chapter}`, ctx);
    return {
      book, chapter, translation: ctx.config.id, reference: formatChapterReference(book, chapter),
      verses: parseNetBody(body, chapter, 1, 999, `${book}.${chapter}`),
      ...(ctx.config.copyright ? { copyright: ctx.config.copyright } : {}),
    };
  },
};
