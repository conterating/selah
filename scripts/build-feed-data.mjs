#!/usr/bin/env node
// Builds public/bibles/<tid>/feed.json = {"<passage id>": ["verse text", ...]}
// for every public-domain translation in public/bibles (a directory with a
// meta.json written by fetch-bibles.mjs), from src/data/passages.json.
//
// Excerpts get balanceQuotes() so a quotation spanning verse boundaries
// never shows a lone “ or ”. No network. Exits 1 and names every passage that is malformed or has a
// missing/empty verse in any translation, so `npm run build` fails loudly.
//
// Usage: node scripts/build-feed-data.mjs

import { readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIBLES = path.join(ROOT, "public", "bibles");
const PASSAGES = path.join(ROOT, "src", "data", "passages.json");
const ID_RE = /^([1-3]?[A-Z]{2,3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/;

/**
 * Balances curly DOUBLE quotes in an excerpt whose quotation spans verse
 * boundaries: prepend “ for unmatched ”, append ” for an unclosed “.
 * Mirror of src/lib/bible/quotes.ts — keep in sync.
 */
export function balanceQuotes(verses) {
  const out = [...verses];
  if (out.length === 0) return out;
  let open = 0;
  let unmatchedClose = 0;
  for (const v of out) {
    for (const ch of v) {
      if (ch === "\u201c") open++;
      else if (ch === "\u201d") {
        if (open > 0) open--;
        else unmatchedClose++;
      }
    }
  }
  if (unmatchedClose > 0) out[0] = "\u201c".repeat(unmatchedClose) + out[0];
  if (open > 0) out[out.length - 1] = out[out.length - 1] + "\u201d".repeat(open);
  return out;
}

async function loadBooks() {
  const src = await readFile(path.join(ROOT, "src", "lib", "bible", "books.ts"), "utf8");
  const books = [...src.matchAll(/\["([1-3]?[A-Z]{2,3})",\s*"([^"]+)",\s*(\d+)\]/g)].map(
    (m) => [m[1], Number(m[3])],
  );
  if (books.length !== 66) throw new Error(`Expected 66 books in books.ts, parsed ${books.length}`);
  return new Map(books);
}

async function publicDomainTranslations() {
  const out = [];
  for (const d of await readdir(BIBLES, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const metaPath = path.join(BIBLES, d.name, "meta.json");
    if (!existsSync(metaPath)) continue;
    const meta = JSON.parse(await readFile(metaPath, "utf8"));
    if (meta.license === "public-domain") out.push(d.name);
  }
  return out.sort();
}

/** Structural checks on one curated entry; returns a list of problems. */
function checkEntry(p, i, books) {
  const where = `passages.json[${i}]${p && typeof p.id === "string" ? ` (${p.id})` : ""}`;
  if (!p || typeof p !== "object") return [`${where}: not an object`];
  const errs = [];
  const m = typeof p.id === "string" ? ID_RE.exec(p.id) : null;
  if (!m) return [`${where}: id must look like "JHN.3.16" or "PSA.23.1-3"`];
  const [, book, ch, s, e] = m;
  const expect = { book, chapter: Number(ch), start: Number(s), end: Number(e ?? s) };
  for (const [k, v] of Object.entries(expect)) {
    if (p[k] !== v) errs.push(`${where}: ${k} is ${JSON.stringify(p[k])}, id implies ${JSON.stringify(v)}`);
  }
  if (!books.has(book)) errs.push(`${where}: unknown book "${book}"`);
  else if (expect.chapter < 1 || expect.chapter > books.get(book)) errs.push(`${where}: chapter out of range`);
  if (expect.start < 1 || expect.end < expect.start) errs.push(`${where}: bad verse range`);
  if (e !== undefined && Number(e) === Number(s)) errs.push(`${where}: single verse must not use a range id`);
  if (!Array.isArray(p.themes)) errs.push(`${where}: themes must be an array`);
  return errs;
}

async function main() {
  const books = await loadBooks();
  const passages = JSON.parse(await readFile(PASSAGES, "utf8"));
  if (!Array.isArray(passages) || passages.length === 0) throw new Error("passages.json must be a non-empty array");

  const errors = [];
  const seen = new Set();
  const valid = [];
  passages.forEach((p, i) => {
    const errs = checkEntry(p, i, books);
    errors.push(...errs);
    if (!errs.length) valid.push(p);
    if (p && typeof p.id === "string") {
      if (seen.has(p.id)) errors.push(`passages.json[${i}]: duplicate id ${p.id}`);
      seen.add(p.id);
    }
  });

  const tids = await publicDomainTranslations();
  if (tids.length === 0) return fail(["no public-domain translations in public/bibles (run: node scripts/fetch-bibles.mjs)"]);

  const feeds = new Map();
  for (const tid of tids) {
    const bookCache = new Map();
    const feed = {};
    for (const p of valid) {
      if (!bookCache.has(p.book)) {
        const file = path.join(BIBLES, tid, `${p.book}.json`);
        bookCache.set(p.book, existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null);
      }
      const data = bookCache.get(p.book);
      const chapter = data?.chapters?.[p.chapter - 1];
      if (!chapter) {
        errors.push(`${tid}: ${p.id}: ${data ? "chapter missing" : `public/bibles/${tid}/${p.book}.json missing`}`);
        continue;
      }
      const verses = [];
      for (let v = p.start; v <= p.end; v++) {
        const text = chapter[v - 1];
        if (typeof text !== "string" || !text.trim()) {
          errors.push(`${tid}: ${p.id}: verse ${p.chapter}:${v} is ${text === undefined ? "missing" : "empty"} in this translation`);
        }
        verses.push(text ?? "");
      }
      feed[p.id] = balanceQuotes(verses);
    }
    feeds.set(tid, feed);
  }
  if (errors.length) return fail(errors); // write nothing unless every translation is complete
  for (const [tid, feed] of feeds) {
    const json = JSON.stringify(feed);
    await writeFile(path.join(BIBLES, tid, "feed.json"), json + "\n");
    console.log(`build-feed-data: ${tid}/feed.json ${passages.length} passages, ${(json.length / 1024).toFixed(1)} KiB`);
  }
}

function fail(errors) {
  console.error(`build-feed-data: ${errors.length} problem(s):\n  ${errors.join("\n  ")}`);
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`build-feed-data: ${err.message}`);
    process.exit(1);
  });
}
