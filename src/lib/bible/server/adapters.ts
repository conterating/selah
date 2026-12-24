// SERVER ONLY (imported by src/app/api/** route handlers; never by client code).
// Remote-provider registry: each provider kind maps to one adapter that knows
// its env vars, endpoint, caching rules and attribution. OWNER: data agent.
import type { BookId } from "@/lib/bible/books";
import {
  enabledRemoteTranslations, getTranslationConfig, toTranslationInfo, type TranslationConfig,
} from "@/lib/bible/translations";
import type { ChapterText, PassageRef, PassageText, TranslationInfo } from "@/lib/types";
import { apiBibleAdapter } from "./api-bible";
import type { AdapterContext, RemoteAdapter, RemoteConfig, RemoteKind } from "./common";
import { esvAdapter } from "./esv";
import { netAdapter } from "./net";

export { UpstreamError } from "./common";

const ADAPTERS: { [K in RemoteKind]: RemoteAdapter<K> } = {
  "api-bible": apiBibleAdapter,
  esv: esvAdapter,
  net: netAdapter,
};

/** A configured remote translation, ready to call (secrets bound, never exposed). */
export interface RemoteSession {
  ok: true;
  config: TranslationConfig;
  cacheControl: string;
  getPassages(refs: readonly PassageRef[], signal: AbortSignal): Promise<PassageText[]>;
  getChapter(book: BookId, chapter: number, signal: AbortSignal): Promise<ChapterText>;
  info(signal: AbortSignal): Promise<TranslationInfo>;
}

export type Resolved = RemoteSession | { ok: false; status: number; code: string; message: string };

function session(config: RemoteConfig): RemoteSession | null {
  if (config.enabled === false) return null;
  const adapter = ADAPTERS[config.provider.kind] as RemoteAdapter;
  const creds = adapter.credentials(config);
  if (!creds) return null;
  const ctx = (signal: AbortSignal): AdapterContext => ({ config, creds, signal });
  return {
    ok: true,
    config,
    cacheControl: config.cacheControl ?? adapter.cacheControl,
    getPassages: (refs, signal) => adapter.getPassages(refs, ctx(signal)),
    getChapter: (book, chapter, signal) => adapter.getChapter(book, chapter, ctx(signal)),
    async info(signal) {
      const base = toTranslationInfo(config);
      if (!adapter.metadata) return base;
      try {
        return { ...base, ...(await adapter.metadata(ctx(signal))), id: base.id, license: base.license, offline: false };
      } catch {
        return base; // metadata is best-effort
      }
    },
  };
}

/** Looks up a remote translation and checks it is enabled and configured. */
export function resolveRemote(tid: string): Resolved {
  const config = getTranslationConfig(tid);
  if (!config) return { ok: false, status: 404, code: "unknown_translation", message: `Unknown translation "${tid}"` };
  if (config.provider.kind === "static") {
    return {
      ok: false, status: 400, code: "static_translation",
      message: `${config.abbreviation} is public domain; load /bibles/${config.id}/<BOOK>.json instead`,
    };
  }
  return session(config as RemoteConfig) ?? {
    ok: false, status: 503, code: "not_configured", message: `${config.abbreviation} is not available on this server`,
  };
}

/** Remote translations enabled in the registry AND configured in env, with provider metadata. */
export async function configuredRemoteTranslations(signal: AbortSignal): Promise<TranslationInfo[]> {
  const sessions = enabledRemoteTranslations()
    .map((t) => session(t as RemoteConfig))
    .filter((s): s is RemoteSession => s !== null);
  return Promise.all(sessions.map((s) => s.info(signal)));
}
