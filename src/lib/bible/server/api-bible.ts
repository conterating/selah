// SERVER ONLY. API.Bible adapter (https://docs.api.bible). OWNER: data agent.
// - Auth: `api-key` header from env API_BIBLE_KEY; the bible id comes from the
//   entry's `bibleIdEnv` env var (or literal `bibleId`). Neither leaves the server.
// - Passages: /bibles/{id}/passages/JHN.3.16-JHN.3.17, chapters: /chapters/JHN.3,
//   content-type=text, no notes/titles, verse numbers on so we can split per
//   verse (the text itself is not modified). <= 200 verses per request (our
//   max passage is 60 verses, the longest chapter 176).
// - Returns the provider's `copyright` and `meta.fumsToken` (FUMS view tracking
//   is reported client-side via trackDisplay()).
// - Server cache: responses are cached with `use cache` for 14 days and expire
//   by 30 days (API.Bible: cached content must be refreshed at least every 30
//   days). Our route sends `public, s-maxage=1209600, max-age=86400`.
import { cacheLife } from "next/cache";
import type { BookId } from "@/lib/bible/books";
import { formatChapterReference, formatReference, passageId, plainRef } from "@/lib/bible/refs";
import type { PassageRef, TranslationInfo } from "@/lib/types";
import {
  checkVerses, cleanText, env, mapLimit, splitBracketedVerses, UpstreamError,
  type AdapterContext, type RemoteAdapter,
} from "./common";

const BASE_URL = "https://rest.api.bible/v1";
const CONTENT_QUERY = new URLSearchParams({
  "content-type": "text",
  "include-notes": "false",
  "include-titles": "false",
  "include-chapter-numbers": "false",
  "include-verse-numbers": "true",
  "include-verse-spans": "false",
}).toString();
const DAY = 86_400;

interface Fetched {
  status: number;
  content?: string;
  copyright?: string;
  fumsToken?: string;
  abbreviation?: string;
  name?: string;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * Cached upstream GET. Not-found answers are cached as values; transient
 * failures throw (and are therefore not cached). The API key is read here, not
 * passed in, so it never becomes part of a cache key.
 */
async function cachedGet(bibleId: string, path: string, query: string): Promise<Fetched> {
  "use cache";
  cacheLife({ stale: DAY, revalidate: 14 * DAY, expire: 30 * DAY });
  const key = env("API_BIBLE_KEY");
  if (!key) throw new Error("API_BIBLE_KEY missing");
  const url = `${BASE_URL}/bibles/${bibleId}${path ? `/${path}` : ""}${query ? `?${query}` : ""}`;
  const res = await fetch(url, {
    headers: { "api-key": key, accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 400 || res.status === 404) return { status: res.status };
  if (!res.ok) throw new Error(`API.Bible HTTP ${res.status}`);
  const body = (await res.json()) as {
    data?: Record<string, unknown>;
    meta?: Record<string, unknown>;
  };
  const d = body.data ?? {};
  return {
    status: 200,
    content: str(d.content),
    copyright: str(d.copyright),
    fumsToken: str(body.meta?.fumsToken),
    abbreviation: str(d.abbreviationLocal) ?? str(d.abbreviation),
    name: str(d.nameLocal) ?? str(d.name),
  };
}

async function get(ctx: AdapterContext<"api-bible">, path: string, query: string): Promise<Fetched> {
  let r: Fetched;
  try {
    r = await cachedGet(ctx.creds.bibleId, path, query);
  } catch {
    throw new UpstreamError("API.Bible is unavailable", 503, "60");
  }
  if (r.status === 404) throw new UpstreamError("Passage not found at provider", 404);
  if (r.status === 400) throw new UpstreamError("Provider rejected the reference", 400);
  return r;
}

function extras(r: Fetched, ctx: AdapterContext<"api-bible">) {
  const copyright = r.copyright ? cleanText(r.copyright) : ctx.config.copyright;
  return { ...(copyright ? { copyright } : {}), ...(r.fumsToken ? { fumsToken: r.fumsToken } : {}) };
}

function versesOf(r: Fetched, start: number, end: number, what: string) {
  if (!r.content) throw new UpstreamError(`Unexpected provider response for ${what}`, 502);
  let verses = splitBracketedVerses(r.content);
  // Single verse without a number marker: the whole content is that verse.
  if (verses.length === 0 && start === end) verses = [{ verse: start, text: cleanText(r.content) }];
  return checkVerses(verses, start, end, what);
}

export const apiBibleAdapter: RemoteAdapter<"api-bible"> = {
  credentials(config) {
    const key = env("API_BIBLE_KEY");
    const p = config.provider;
    const bibleId = p.bibleId ?? (p.bibleIdEnv ? env(p.bibleIdEnv) : null);
    if (!key || !bibleId || !/^[A-Za-z0-9-]{1,64}$/.test(bibleId)) return null;
    return { bibleId };
  },
  cacheControl: "public, s-maxage=1209600, max-age=86400",

  getPassages(refs, ctx) {
    // No multi-passage endpoint: fan out (each call is cached server-side).
    return mapLimit(refs, 4, async (ref: PassageRef) => {
      const first = `${ref.book}.${ref.chapter}.${ref.start}`;
      const id = ref.end > ref.start ? `${first}-${ref.book}.${ref.chapter}.${ref.end}` : first;
      const r = await get(ctx, `passages/${id}`, CONTENT_QUERY);
      return {
        ref: plainRef(ref), translation: ctx.config.id, reference: formatReference(ref),
        verses: versesOf(r, ref.start, ref.end, passageId(ref)), ...extras(r, ctx),
      };
    });
  },

  async getChapter(book: BookId, chapter: number, ctx) {
    const r = await get(ctx, `chapters/${book}.${chapter}`, CONTENT_QUERY);
    return {
      book, chapter, translation: ctx.config.id, reference: formatChapterReference(book, chapter),
      verses: versesOf(r, 1, 999, `${book}.${chapter}`), ...extras(r, ctx),
    };
  },

  async metadata(ctx) {
    const r = await get(ctx, "", "");
    const info: Partial<TranslationInfo> = {};
    if (r.abbreviation) info.abbreviation = r.abbreviation; // terms: use API.Bible's abbreviation
    if (r.name) info.name = r.name;
    if (r.copyright) info.copyright = cleanText(r.copyright);
    return info;
  },
};
