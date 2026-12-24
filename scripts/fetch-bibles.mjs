#!/usr/bin/env node
// Downloads the public-domain Bibles (KJV, WEB, ASV, BSB) from eBible.org as USFM,
// converts them to Selah's plain-text book files and writes
//   public/bibles/<tid>/<BOOK>.json  = {"book","translation","chapters":[["v1","v2",...],...]}
//   public/bibles/<tid>/meta.json    = provenance (source URL, license page, zip sha256)
//
// Usage: node scripts/fetch-bibles.mjs [kjv web asv]   (default: all)
//
// Safety: every download goes into a fresh temp dir and is only ever *parsed*
// (ZIP central directory + inflate, then UTF-8 USFM text). Nothing downloaded
// is executed. Only the 66 protocanonical books listed in books.ts are read;
// deuterocanonical/front-matter files in the archives are ignored.
//
// Text policy: footnotes (\f), cross references (\x), Strong's/lemma
// attributes (\w ...|strong=""), word/character markup, KJV italics (\add),
// KJV pilcrows (¶), section headings and Psalm titles (\d) are removed.
// Whitespace is collapsed; quotes are normalized to typographic forms (the
// sources already use curly quotes, so this is a no-op safeguard for any
// stray straight quote). Wording and spelling are untouched.

import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "bibles");

/** One entry per public-domain translation. `code` is the eBible.org id. */
const SOURCES = [
  { tid: "kjv", code: "eng-kjv2006", name: "King James Version (1769 text)" },
  { tid: "web", code: "eng-web", name: "World English Bible" },
  { tid: "asv", code: "eng-asv", name: "American Standard Version (1901)" },
  // BSB: dedicated to the public domain 2023-04-30 (https://berean.bible/terms.htm).
  { tid: "bsb", code: "engbsb", name: "Berean Standard Bible" },
];

// ---------------------------------------------------------------- books.ts
/** Reads the canonical 66-book table from src/lib/bible/books.ts (single source of truth). */
export async function loadBooks() {
  const src = await readFile(path.join(ROOT, "src", "lib", "bible", "books.ts"), "utf8");
  const books = [...src.matchAll(/\["([1-3]?[A-Z]{2,3})",\s*"([^"]+)",\s*(\d+)\]/g)].map(
    (m) => ({ id: m[1], name: m[2], chapters: Number(m[3]) }),
  );
  if (books.length !== 66) throw new Error(`Expected 66 books in books.ts, parsed ${books.length}`);
  return books;
}

// ---------------------------------------------------------------- download
async function download(url, maxBytes) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error(`GET ${url}: ${buf.length} bytes exceeds limit`);
  return buf;
}

/** Fetches the eBible.org copyright page and insists it declares Public Domain. */
async function checkLicense(code) {
  const url = `https://ebible.org/${code}/copyright.htm`;
  const html = (await download(url, 2_000_000)).toString("utf8");
  const text = html.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");
  if (!/public domain/i.test(text)) throw new Error(`${url} does not state "Public Domain"; refusing`);
  return { url };
}

// ---------------------------------------------------------------- tiny ZIP reader
/** Returns Map<name, () => Buffer> for a (non-zip64) ZIP archive. Data only, no execution. */
function readZip(buf) {
  const MAX_ENTRY = 32 * 1024 * 1024;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a ZIP archive (no end-of-central-directory)");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt ZIP central directory");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (usize > MAX_ENTRY || csize === 0xffffffff) throw new Error(`ZIP entry too large: ${name}`);
    entries.set(name, () => {
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`Bad local header: ${name}`);
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      throw new Error(`Unsupported ZIP compression ${method} for ${name}`);
    });
  }
  return entries;
}

// ---------------------------------------------------------------- USFM -> verses
// Paragraph-level markers whose content is NOT verse text (headings, titles, intros).
// \\qc is only used for the Psalm 119 acrostic letters ("ב BETH.") in these sources.
const HEADING = /^(qc|id|ide|h\d?|toc\d|toca\d|mt\d?|mte\d?|ms\d?|mr|s\d?|sr|sp|r|d|qa|qd|cl|cp|cd|rem|sts|restore|periph|lit|imt\d?|is\d?|ip|ipi|im|imi|ipq|imq|ipr|iq\d?|ib|ili\d?|iot|io\d?|iex|imte\d?|ie)$/;
// Paragraph-level markers that only break lines inside verse text.
const PARAGRAPH = /^(p|m|po|pr|cls|pmo|pm|pmc|pmr|pi\d?|mi|nb|pc|ph\d?|b|q\d?|qr|qm\d?|li\d?|lh|lf|lim\d?|tr|th\d?|tc\d?|thr\d?|tcr\d?|pb)$/;
// Notes/other content removed together with their payload, up to the closing marker.
const DROP_SPAN = /^(f|fe|ef|x|ex|fig|rq|ca|va|vp|cat)$/;
// Character markers: keep the text, drop the marker (KJV \add italics included).
const CHAR = /^(w|wj|add|nd|k|bk|qs|qt|qac|tl|sc|it|bd|bdit|em|no|sup|pn|png|addpn|dc|sls|wh|wg|wa|ord|ior|iqt|jmp|fv|fk|fq|fqa|ft|fr|fl|fp|fw|xo|xk|xq|xt|xta|xop|xot|xnt|xdc)$/;

/**
 * Parses one USFM book into chapters[c-1][v-1] strings.
 * Returns { chapters, dropped } where dropped counts stray non-verse text chunks.
 */
export function parseUsfm(src, label) {
  // Strip word-level attributes: \w word|strong="H1234" x-morph="..."\w*
  src = src.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\|[^\\|\n]*(?=\\\+?[a-z]+\d*\*)/g, "");
  const chapters = [];
  let chapter = 0;
  let verse = 0;
  let mode = "text"; // "text" | "heading"
  let drop = null; // closing marker name while inside a DROP_SPAN
  let dropped = 0;
  const re = /\\(\+?)([a-z]+\d*(?:-[se])?)(\*?)/g;
  let last = 0;

  const emit = (text) => {
    if (drop || mode === "heading" || !text) return;
    if (chapter === 0 || verse === 0) {
      if (text.trim()) {
        dropped++;
        if (process.env.DEBUG_USFM) console.warn(`${label}: skipped non-verse text ${JSON.stringify(text.trim().slice(0, 80))}`);
      }
      return;
    }
    const ch = chapters[chapter - 1];
    ch[verse - 1] = (ch[verse - 1] ?? "") + text;
  };

  for (let m; (m = re.exec(src)); ) {
    const [, , name, closing] = m;
    emit(src.slice(last, m.index));
    last = re.lastIndex;
    const eatSpace = () => { if (src[re.lastIndex] === " " || src[re.lastIndex] === "\n") re.lastIndex++; last = re.lastIndex; };

    if (drop) {
      if (closing && name === drop) { drop = null; }
      continue;
    }
    if (DROP_SPAN.test(name)) {
      if (closing) continue; // stray closer
      drop = name;
      continue;
    }
    if (name === "c" || name === "v") {
      const num = /^\s+(\d+)(?:-(\d+))?[a-z]?\s?/.exec(src.slice(re.lastIndex, re.lastIndex + 16));
      if (!num) throw new Error(`${label}: bad \\${name} near offset ${m.index}`);
      re.lastIndex += num[0].length;
      last = re.lastIndex;
      if (name === "c") {
        chapter = Number(num[1]);
        verse = 0;
        mode = "text";
        while (chapters.length < chapter) chapters.push([]);
      } else {
        verse = Number(num[1]);
        mode = "text";
        if (chapter === 0) throw new Error(`${label}: verse before first chapter`);
        const ch = chapters[chapter - 1];
        // A bridged verse (\v 15-16) keeps its text on the first number; the rest are present-but-empty.
        const end = num[2] ? Number(num[2]) : verse;
        for (let v = verse; v <= end; v++) ch[v - 1] ??= "";
      }
      continue;
    }
    if (closing) continue; // closing char marker: just drop it
    if (HEADING.test(name)) { mode = "heading"; eatSpace(); continue; }
    if (PARAGRAPH.test(name)) { mode = "text"; emit(" "); eatSpace(); continue; }
    if (CHAR.test(name)) { eatSpace(); continue; }
    throw new Error(`${label}: unknown USFM marker \\${name} (add it to a category in fetch-bibles.mjs)`);
  }
  emit(src.slice(last));
  if (drop) throw new Error(`${label}: unterminated \\${drop}`);

  for (const ch of chapters) {
    for (let i = 0; i < ch.length; i++) ch[i] = normalizeText(ch[i] ?? "");
  }
  return { chapters, dropped };
}

/** Plain-text normalization shared by all translations. */
export function normalizeText(s) {
  s = s
    .replace(/¶\s*/g, "") // KJV pilcrows
    .replace(/[  -​  　\t\n]/g, " ")
    // Typographic quotes (no-op for current sources, which are already curly).
    .replace(/(\p{L})'(\p{L})/gu, "$1’$2")
    .replace(/(^|[\s(\[—])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s(\[—“])'/g, "$1‘")
    .replace(/'/g, "’")
    // ASV prints Selah with an unmatched opening bracket ("[Selah"); drop the lone bracket.
    .replace(/\[(Selah\b)(?![^\[\]]*\])/g, "$1")
    .replace(/ {2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
  if (/[\\|]/.test(s)) throw new Error(`Leftover USFM markup in: ${s.slice(0, 120)}`);
  return s;
}

// ---------------------------------------------------------------- main
async function main() {
  const wanted = process.argv.slice(2);
  const sources = wanted.length ? SOURCES.filter((s) => wanted.includes(s.tid)) : SOURCES;
  if (wanted.length && sources.length !== wanted.length) {
    throw new Error(`Unknown translation id(s). Known: ${SOURCES.map((s) => s.tid).join(", ")}`);
  }
  const books = await loadBooks();
  const tmp = await mkdtemp(path.join(tmpdir(), "selah-bibles-"));
  try {
    for (const s of sources) {
      const license = await checkLicense(s.code);
      const zipUrl = `https://ebible.org/Scriptures/${s.code}_usfm.zip`;
      const zipBuf = await download(zipUrl, 64 * 1024 * 1024);
      const zipPath = path.join(tmp, `${s.code}_usfm.zip`);
      await writeFile(zipPath, zipBuf); // kept only for debugging; parsed from memory
      const sha256 = createHash("sha256").update(zipBuf).digest("hex");
      const entries = readZip(zipBuf);
      const byBook = new Map();
      for (const name of entries.keys()) {
        const m = /^(?:.*\/)?\d+-([0-9A-Z]{3})[^/]*\.usfm$/i.exec(name);
        if (m) byBook.set(m[1].toUpperCase(), name);
      }

      const outDir = path.join(OUT_DIR, s.tid);
      await rm(outDir, { recursive: true, force: true });
      await mkdir(outDir, { recursive: true });
      let verses = 0, empty = 0, dropped = 0;
      const emptyList = [];
      for (const b of books) {
        const entry = byBook.get(b.id);
        if (!entry) throw new Error(`${s.code}: missing book ${b.id}`);
        const parsed = parseUsfm(entries.get(entry)().toString("utf8"), `${s.tid}/${b.id}`);
        if (parsed.chapters.length !== b.chapters) {
          throw new Error(`${s.tid}/${b.id}: ${parsed.chapters.length} chapters, books.ts says ${b.chapters}`);
        }
        parsed.chapters.forEach((ch, ci) => {
          if (ch.length === 0) throw new Error(`${s.tid}/${b.id} ${ci + 1}: empty chapter`);
          ch.forEach((t, vi) => {
            verses++;
            if (!t) { empty++; emptyList.push(`${b.id}.${ci + 1}.${vi + 1}`); }
          });
        });
        dropped += parsed.dropped;
        const json = JSON.stringify({ book: b.id, translation: s.tid, chapters: parsed.chapters });
        await writeFile(path.join(outDir, `${b.id}.json`), json + "\n");
      }
      const meta = {
        translation: s.tid,
        name: s.name,
        license: "public-domain",
        licenseVerified: "source copyright page states Public Domain",
        licenseUrl: license.url,
        source: zipUrl,
        sourceSha256: sha256,
        fetched: new Date().toISOString().slice(0, 10),
        verses,
        emptyVerses: emptyList,
      };
      await writeFile(path.join(outDir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
      console.log(
        `${s.tid}: ${books.length} books, ${verses} verse slots, ${empty} empty` +
          (empty ? ` (${emptyList.slice(0, 12).join(" ")}${empty > 12 ? " ..." : ""})` : "") +
          (dropped ? `, ${dropped} non-verse text chunks skipped` : ""),
      );
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`fetch-bibles: ${err.message}`);
    process.exit(1);
  });
}
