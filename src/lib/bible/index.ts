// PUBLIC CLIENT API of the translation layer. OWNER: data agent.
// The feed/UI imports ONLY from "@/lib/bible" (this file) and books.ts.
//
// - Public-domain translations (KJV/WEB/ASV/BSB) load static JSON from
//   /bibles/<tid>/ (feed.json for curated passages, <BOOK>.json otherwise);
//   works offline once the service worker has cached those files.
// - Copyrighted translations go through our /api/* route handlers only.
// Errors reject with BibleError (see .code); aborts reject with the signal's reason.
// Call trackDisplay(passageOrChapter) every time text is shown (API.Bible FUMS;
// no-op for translations without a fumsToken).
import type {
  ChapterText, PassageRef, PassageText, TranslationId, TranslationInfo,
} from "@/lib/types";
import { BibleError, type BibleProvider } from "./provider";
import { RemoteProvider } from "./remote-provider";
import { StaticProvider } from "./static-provider";
import {
  enabledRemoteTranslations, getTranslationConfig, shouldBalanceQuotes, STATIC_TRANSLATIONS, toTranslationInfo,
} from "./translations";

export { BibleError, isAbortError, type BibleErrorCode, type BibleProvider } from "./provider";
export { formatChapterReference, formatReference, parsePassageId, passageId } from "./refs";
export { balanceQuotes } from "./quotes";
export { trackDisplay } from "./fums";

export const DEFAULT_TRANSLATION: TranslationId = "kjv";

// ------------------------------------------------------------ translations

/** localStorage cache of the server's configured remote translations (metadata only, no text). */
const REMOTE_LS_KEY = "selah:remote-translations";
const FIRST_LOAD_WAIT_MS = 1500;

interface RemoteCache { translations: TranslationInfo[]; at: number }

const optStr = (v: unknown, max = 2000) => (typeof v === "string" && v.length <= max ? v : undefined);

/**
 * Accepts only ids this build knows and has enabled; registry info is the base,
 * the server may refine display fields (API.Bible's official abbreviation/name,
 * copyright notice). Anything malformed is dropped.
 */
function sanitizeRemote(list: unknown): TranslationInfo[] {
  if (!Array.isArray(list)) return [];
  const enabled = new Map(enabledRemoteTranslations().map((t) => [t.id, t]));
  const out: TranslationInfo[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const cfg = typeof item?.id === "string" ? enabled.get(item.id) : undefined;
    if (!cfg || out.some((t) => t.id === cfg.id)) continue;
    const info = toTranslationInfo(cfg);
    info.abbreviation = optStr(item.abbreviation, 16) ?? info.abbreviation;
    info.name = optStr(item.name, 120) ?? info.name;
    const copyright = optStr(item.copyright);
    if (copyright) info.copyright = copyright;
    out.push(info);
  }
  return out;
}

function readRemoteCache(): RemoteCache | null {
  try {
    const raw = localStorage.getItem(REMOTE_LS_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<RemoteCache>;
    if (!Array.isArray(v.translations)) return null;
    return { translations: sanitizeRemote(v.translations), at: Number(v.at) || 0 };
  } catch {
    return null;
  }
}

let refreshing: Promise<TranslationInfo[] | null> | null = null;

/** Fetches /api/translations once per page load; resolves null on any failure. */
function refreshRemoteTranslations(): Promise<TranslationInfo[] | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch("/api/translations", { headers: { accept: "application/json" } });
      if (!res.ok) return null;
      const body = (await res.json()) as { translations?: unknown };
      const translations = sanitizeRemote(body.translations);
      remoteInfo = new Map(translations.map((t) => [t.id, t]));
      try {
        localStorage.setItem(REMOTE_LS_KEY, JSON.stringify({ translations, at: Date.now() } satisfies RemoteCache));
      } catch {
        // storage full/blocked: fine, we just re-fetch next time
      }
      return translations;
    } catch {
      return null; // offline: fail silently
    }
  })();
  return refreshing;
}

/** Latest server-refined info per remote id (for getTranslationInfo). */
let remoteInfo = new Map<TranslationId, TranslationInfo>();

/**
 * Translations usable right now: public-domain always (instantly, offline
 * too), plus remote ones the server has configured. Remote availability comes
 * from the localStorage cache and is refreshed in the background; only on a
 * first-ever online visit does this wait (briefly) for the server.
 */
export async function listTranslations(): Promise<TranslationInfo[]> {
  const base = [...STATIC_TRANSLATIONS];
  if (typeof window === "undefined" || enabledRemoteTranslations().length === 0) return base;
  const cached = readRemoteCache();
  const refresh = refreshRemoteTranslations();
  if (cached) {
    if (remoteInfo.size === 0) remoteInfo = new Map(cached.translations.map((t) => [t.id, t]));
    return [...base, ...cached.translations];
  }
  if (navigator.onLine === false) return base;
  const fresh = await Promise.race([
    refresh,
    new Promise<null>((r) => setTimeout(() => r(null), FIRST_LOAD_WAIT_MS)),
  ]);
  return [...base, ...(fresh ?? [])];
}

/** Registry info for any known translation id (configured or not). */
export function getTranslationInfo(id: TranslationId): TranslationInfo | undefined {
  const refined = remoteInfo.get(id);
  if (refined) return refined;
  const cfg = getTranslationConfig(id);
  return cfg ? toTranslationInfo(cfg) : undefined;
}

// ------------------------------------------------------------ providers

const providers = new Map<TranslationId, BibleProvider>();

function providerFor(tid: TranslationId): BibleProvider {
  let p = providers.get(tid);
  if (p) return p;
  const cfg = getTranslationConfig(tid);
  if (!cfg) throw new BibleError("unknown_translation", `Unknown translation "${tid}"`);
  if (cfg.provider.kind === "static") {
    p = new StaticProvider(tid);
  } else {
    if (cfg.enabled === false) throw new BibleError("not_configured", `${cfg.abbreviation} is not enabled`);
    p = new RemoteProvider(tid, shouldBalanceQuotes(cfg));
  }
  providers.set(tid, p);
  return p;
}

/** Batch fetch, used for prefetching. Preserves input order; rejects if any ref fails. */
export async function getPassages(
  refs: PassageRef[], translation: TranslationId, opts?: { signal?: AbortSignal },
): Promise<PassageText[]> {
  if (refs.length === 0) return [];
  return providerFor(translation).getPassages(refs, opts);
}

export async function getPassage(
  ref: PassageRef, translation: TranslationId, opts?: { signal?: AbortSignal },
): Promise<PassageText> {
  return (await getPassages([ref], translation, opts))[0];
}

export async function getChapter(
  book: string, chapter: number, translation: TranslationId, opts?: { signal?: AbortSignal },
): Promise<ChapterText> {
  return providerFor(translation).getChapter(book, chapter, opts);
}
