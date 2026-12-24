// SERVER ONLY. Shared types/helpers for remote-provider adapters. OWNER: data agent.
import type { BookId } from "@/lib/bible/books";
import type { ProviderConfig, TranslationConfig } from "@/lib/bible/translations";
import type { ChapterText, PassageRef, PassageText, TranslationInfo, VerseText } from "@/lib/types";

export type RemoteKind = Exclude<ProviderConfig["kind"], "static">;

export type RemoteConfig<K extends RemoteKind = RemoteKind> =
  TranslationConfig & { provider: Extract<ProviderConfig, { kind: K }> };

export interface AdapterContext<K extends RemoteKind = RemoteKind> {
  config: RemoteConfig<K>;
  /** Secrets/ids resolved from env by `credentials()`. Never sent to clients. */
  creds: Record<string, string>;
  signal: AbortSignal;
}

export interface RemoteAdapter<K extends RemoteKind = RemoteKind> {
  /** Reads env for this entry; null = not configured (translation is not offered). */
  credentials(config: RemoteConfig<K>): Record<string, string> | null;
  /** Default Cache-Control for our proxied responses (entry.cacheControl overrides). */
  cacheControl: string;
  getPassages(refs: readonly PassageRef[], ctx: AdapterContext<K>): Promise<PassageText[]>;
  getChapter(book: BookId, chapter: number, ctx: AdapterContext<K>): Promise<ChapterText>;
  /** Optional provider metadata (official abbreviation/name/copyright) for /api/translations. */
  metadata?(ctx: AdapterContext<K>): Promise<Partial<TranslationInfo>>;
}

/** Upstream/provider failure with the HTTP status we should answer with. */
export class UpstreamError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter?: string) {
    super(message);
    this.name = "UpstreamError";
  }
}

export function env(name: string): string | null {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : null;
}

/** Runs fn over items with bounded concurrency, preserving order. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Collapses whitespace and strips any HTML tags/entities a provider leaves in plain text. */
export function cleanText(s: string): string {
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}

/**
 * Splits provider plain text with bracketed verse numbers ("[16] For God ... [17] ...")
 * into verses. Text before the first marker is ignored.
 */
export function splitBracketedVerses(text: string): VerseText[] {
  const verses: VerseText[] = [];
  const marks = [...text.matchAll(/\[(\d{1,3})\]/g)];
  marks.forEach((m, i) => {
    const from = m.index! + m[0].length;
    const to = i + 1 < marks.length ? marks[i + 1].index! : text.length;
    const t = cleanText(text.slice(from, to));
    if (t) verses.push({ verse: Number(m[1]), text: t });
  });
  return verses;
}

/** Keeps verses within [start,end], ascending and unique; throws 502 if the shape is wrong. */
export function checkVerses(verses: VerseText[], start: number, end: number, what: string): VerseText[] {
  const inRange = verses.filter((v) => v.verse >= start && v.verse <= end);
  for (let i = 1; i < inRange.length; i++) {
    if (inRange[i].verse <= inRange[i - 1].verse) throw new UpstreamError(`Malformed provider text for ${what}`, 502);
  }
  if (inRange.length === 0) throw new UpstreamError(`${what} not found at provider`, 404);
  return inRange;
}

/** Fetch with a timeout chained to the incoming request's signal; maps HTTP errors. */
export async function upstreamFetch(url: string, init: RequestInit & { signal?: AbortSignal }): Promise<Response> {
  const timeout = AbortSignal.timeout(10_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal, cache: "no-store" });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw new UpstreamError("Upstream request failed", 502);
  }
  if (res.ok) return res;
  if (res.status === 429) throw new UpstreamError("Rate limited by provider", 503, res.headers.get("retry-after") ?? "60");
  if (res.status === 401 || res.status === 403) throw new UpstreamError("Provider rejected our credentials", 503);
  if (res.status === 404) throw new UpstreamError("Passage not found at provider", 404);
  if (res.status === 400) throw new UpstreamError("Provider rejected the reference", 400);
  throw new UpstreamError(`Provider error ${res.status}`, 502);
}
