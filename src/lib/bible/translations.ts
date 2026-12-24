// Translation registry. OWNER: data agent. Isomorphic and secret-free: it is
// bundled into the client. API keys/ids never appear here; server adapters read
// them from env vars at request time (src/lib/bible/server/*).
//
// Adding a translation = adding ONE entry to TRANSLATIONS:
//  - public domain ("static"): also add its eBible.org code to SOURCES in
//    scripts/fetch-bibles.mjs and run `npm run data:bibles`; text is served
//    from /bibles/<id>/ and works offline.
//  - copyrighted (remote): the entry is offered to users ONLY when the server
//    has the provider's env vars set; otherwise /api/translations omits it:
//      api-bible  API_BIBLE_KEY + the entry's `bibleIdEnv` var (the opaque
//                 bible id from the API.Bible dashboard, e.g. API_BIBLE_NIV_ID).
//                 Look ids up with GET https://rest.api.bible/v1/bibles?abbreviation=NIV
//                 (only Bibles your key may use are listed).
//      esv        ESV_API_KEY (Crossway; non-commercial, see their terms).
//      net        ENABLE_NET_BIBLE=1 (keyless labs.bible.org; API terms unverified).
//    `enabled: false` is a hard off switch regardless of env.
import type { TranslationId, TranslationInfo } from "@/lib/types";

export type ProviderConfig =
  /** Static JSON under /bibles/<id>/ (public domain, offline-capable). */
  | { kind: "static" }
  /** API.Bible. Bible id comes from env var `bibleIdEnv` (or a literal `bibleId`). */
  | { kind: "api-bible"; bibleIdEnv?: string; bibleId?: string }
  /** Crossway ESV API (https://api.esv.org). */
  | { kind: "esv" }
  /** NET Bible via labs.bible.org (keyless). */
  | { kind: "net" };

export type ProviderKind = ProviderConfig["kind"];

export interface TranslationConfig extends TranslationInfo {
  provider: ProviderConfig;
  /** Hard off switch. Default true (remote entries are still env-gated). */
  enabled?: boolean;
  /** Cache-Control for our proxy responses; overrides the adapter default. */
  cacheControl?: string;
  /**
   * Add a missing “ / ” at excerpt edges when a quotation spans verse
   * boundaries (src/lib/bible/quotes.ts). Default: true for public domain,
   * false for copyrighted text, whose terms forbid modifying the text.
   */
  balanceQuotes?: boolean;
}

const API_BIBLE = { attribution: "API.Bible", attributionUrl: "https://api.bible", viaApiBible: true } as const;

export const TRANSLATIONS: readonly TranslationConfig[] = [
  // ---- public domain, bundled, offline
  { id: "kjv", abbreviation: "KJV", name: "King James Version", license: "public-domain", offline: true, provider: { kind: "static" } },
  { id: "web", abbreviation: "WEB", name: "World English Bible", license: "public-domain", offline: true, provider: { kind: "static" } },
  { id: "asv", abbreviation: "ASV", name: "American Standard Version", license: "public-domain", offline: true, provider: { kind: "static" } },
  // Public domain since 2023-04-30 (https://berean.bible/terms.htm).
  { id: "bsb", abbreviation: "BSB", name: "Berean Standard Bible", license: "public-domain", offline: true, provider: { kind: "static" } },

  // ---- copyrighted via API.Bible (Starter plan: up to 3 licensed Bibles, non-commercial).
  // abbreviation/name/copyright are refreshed from API.Bible metadata by /api/translations.
  { id: "niv", abbreviation: "NIV", name: "New International Version", license: "copyrighted", offline: false, provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_NIV_ID" }, ...API_BIBLE },
  { id: "nlt", abbreviation: "NLT", name: "New Living Translation", license: "copyrighted", offline: false, provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_NLT_ID" }, ...API_BIBLE },
  { id: "nkjv", abbreviation: "NKJV", name: "New King James Version", license: "copyrighted", offline: false, provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_NKJV_ID" }, ...API_BIBLE },
  { id: "nasb", abbreviation: "NASB", name: "New American Standard Bible", license: "copyrighted", offline: false, provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_NASB_ID" }, ...API_BIBLE },
  { id: "csb", abbreviation: "CSB", name: "Christian Standard Bible", license: "copyrighted", offline: false, provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_CSB_ID" }, ...API_BIBLE },

  // ---- copyrighted, direct publisher APIs
  {
    id: "esv", abbreviation: "ESV", name: "English Standard Version",
    license: "copyrighted", offline: false, provider: { kind: "esv" },
    attribution: "(ESV)", attributionUrl: "https://www.esv.org",
    copyright:
      "Scripture quotations marked “ESV” are from the ESV® Bible (The Holy Bible, English Standard Version®), " +
      "© 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. " +
      "The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. " +
      "The ESV may not be translated into any other language. Users may not copy or download more than 500 verses " +
      "of the ESV Bible or more than one half of any book of the ESV Bible.",
  },
  {
    id: "net", abbreviation: "NET", name: "NET Bible",
    license: "copyrighted", offline: false, provider: { kind: "net" },
    attribution: "(NET)", attributionUrl: "http://netbible.org",
    copyright:
      "The Scriptures quoted are from the NET Bible® http://netbible.com copyright ©1996, 2019 used with " +
      "permission from Biblical Studies Press, L.L.C. All rights reserved",
  },
];

const BY_ID = new Map(TRANSLATIONS.map((t) => [t.id, t]));

export function getTranslationConfig(id: TranslationId): TranslationConfig | undefined {
  return BY_ID.get(id);
}

export function shouldBalanceQuotes(t: TranslationConfig): boolean {
  return t.balanceQuotes ?? t.license === "public-domain";
}

/** The public TranslationInfo shape (strips provider/config fields). */
export function toTranslationInfo(t: TranslationConfig): TranslationInfo {
  const info: TranslationInfo = {
    id: t.id, abbreviation: t.abbreviation, name: t.name, license: t.license, offline: t.offline,
  };
  if (t.attribution) info.attribution = t.attribution;
  if (t.attributionUrl) info.attributionUrl = t.attributionUrl;
  if (t.copyright) info.copyright = t.copyright;
  if (t.viaApiBible) info.viaApiBible = true;
  return info;
}

/** Public-domain translations: always available, in registry order. */
export const STATIC_TRANSLATIONS: readonly TranslationInfo[] = TRANSLATIONS
  .filter((t) => t.provider.kind === "static")
  .map(toTranslationInfo);

/** Remote entries not hard-disabled (env presence is checked server-side). */
export function enabledRemoteTranslations(): TranslationConfig[] {
  return TRANSLATIONS.filter((t) => t.provider.kind !== "static" && t.enabled !== false);
}
