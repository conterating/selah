#!/usr/bin/env node
// Validates the curated feed list (src/data/passages.json). OWNER: content agent.
//
//   node scripts/validate-passages.mjs [--bibles <dir>] [--passages <file>] [--print kjv,web]
//
// --bibles   directory holding <tid>/<BOOK>.json book files (default: public/bibles)
// --passages curated list to check (default: src/data/passages.json)
// --print    also print the text of every passage in the given translations
//
// Checks: schema, id format matches fields, canonical ordering, book id and
// chapter against src/lib/bible/books.ts, 1-3 verses, every verse present and
// non-empty in kjv/web/asv, no duplicate or overlapping ranges, themes from
// THEMES (src/lib/types.ts), 1-3 unique themes, and list-level balance
// thresholds. Prints a summary; exits 1 on any error. No dependencies.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REQUIRED_TRANSLATIONS = ["kjv", "web", "asv", "bsb"];
const MIN_TOTAL = 500;
const MIN_PER_THEME = 12;
const MIN_OT_SHARE = 0.35;
const MAX_BOOK_SHARE = 0.12;
const MAX_VERSES = 3;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  if (!v || v.startsWith("--")) {
    console.error(`Missing value for ${name}`);
    process.exit(2);
  }
  return v;
}

const biblesDir = resolve(arg("--bibles", join(ROOT, "public/bibles")));
const passagesFile = resolve(arg("--passages", join(ROOT, "src/data/passages.json")));
const printTids = arg("--print", "").split(",").filter(Boolean);

// --- Source-of-truth tables, parsed from the TS files (no TS toolchain needed).
function loadBooks() {
  const src = readFileSync(join(ROOT, "src/lib/bible/books.ts"), "utf8");
  const rows = [...src.matchAll(/\[\s*"([1-3A-Z]{3})"\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*\]/g)];
  if (rows.length !== 66) throw new Error(`Parsed ${rows.length} books from books.ts, expected 66`);
  return rows.map(([, id, name, ch], i) => ({
    id, name, chapters: Number(ch), testament: i < 39 ? "OT" : "NT", order: i,
  }));
}
function loadThemes() {
  const src = readFileSync(join(ROOT, "src/lib/types.ts"), "utf8");
  const m = src.match(/THEMES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!m) throw new Error("Could not find THEMES in src/lib/types.ts");
  const themes = [...m[1].matchAll(/"([a-z-]+)"/g)].map((x) => x[1]);
  if (themes.length === 0) throw new Error("THEMES parsed empty");
  return themes;
}

const missingDirs = REQUIRED_TRANSLATIONS.filter((t) => !existsSync(join(biblesDir, t)));
if (missingDirs.length) {
  console.error(
    `No book files for ${missingDirs.join(", ")} under ${biblesDir}.\n` +
      "Generate public/bibles first (data agent's fetch script) or pass --bibles <dir>.",
  );
  process.exit(1);
}

const BOOKS = loadBooks();
const BOOK_BY_ID = new Map(BOOKS.map((b) => [b.id, b]));
const THEMES = loadThemes();
const THEME_SET = new Set(THEMES);

const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

const bookCache = new Map();
function loadBookFile(tid, book) {
  const key = `${tid}/${book}`;
  if (bookCache.has(key)) return bookCache.get(key);
  const file = join(biblesDir, tid, `${book}.json`);
  let data = null;
  if (!existsSync(file)) {
    err(key, `missing book file ${file}`);
  } else {
    try {
      data = JSON.parse(readFileSync(file, "utf8"));
      if (!Array.isArray(data.chapters)) throw new Error("no chapters array");
    } catch (e) {
      err(key, `unreadable book file: ${e.message}`);
      data = null;
    }
  }
  bookCache.set(key, data);
  return data;
}
function verseText(tid, book, chapter, verse) {
  const data = loadBookFile(tid, book);
  const t = data?.chapters?.[chapter - 1]?.[verse - 1];
  return typeof t === "string" ? t.trim() : "";
}

// --- Load list.
let list;
try {
  list = JSON.parse(readFileSync(passagesFile, "utf8"));
} catch (e) {
  console.error(`Cannot read ${passagesFile}: ${e.message}`);
  process.exit(1);
}
if (!Array.isArray(list)) {
  console.error("passages.json must be an array");
  process.exit(1);
}

const KEYS = ["id", "book", "chapter", "start", "end", "themes"];
const ids = new Set();
const byChapter = new Map(); // "BOOK.CH" -> [{start,end,id}]
const valid = [];
let prevKey = null;

list.forEach((p, i) => {
  const where = `#${i} ${p?.id ?? "(no id)"}`;
  if (!p || typeof p !== "object" || Array.isArray(p)) return err(where, "not an object");
  const extra = Object.keys(p).filter((k) => !KEYS.includes(k));
  if (extra.length) err(where, `unexpected keys: ${extra.join(", ")}`);
  const { id, book, chapter, start, end, themes } = p;
  if (typeof id !== "string") return err(where, "id must be a string");
  if (typeof book !== "string") return err(where, "book must be a string");
  for (const [k, v] of [["chapter", chapter], ["start", start], ["end", end]]) {
    if (!Number.isInteger(v) || v < 1) return err(where, `${k} must be a positive integer`);
  }
  const expectedId = start === end ? `${book}.${chapter}.${start}` : `${book}.${chapter}.${start}-${end}`;
  if (id !== expectedId) err(where, `id does not match fields (expected ${expectedId})`);
  if (!/^[1-3A-Z]{3}\.\d+\.\d+(-\d+)?$/.test(id)) err(where, "bad id format");
  if (ids.has(id)) err(where, "duplicate id");
  ids.add(id);

  const info = BOOK_BY_ID.get(book);
  if (!info) return err(where, `unknown book id ${book}`);
  if (chapter > info.chapters) return err(where, `${info.name} has only ${info.chapters} chapters`);
  if (start > end) return err(where, "start > end");
  if (end - start + 1 > MAX_VERSES) err(where, `more than ${MAX_VERSES} verses`);

  if (!Array.isArray(themes) || themes.length < 1 || themes.length > 3) {
    err(where, "themes must be an array of 1-3 items");
  } else {
    if (new Set(themes).size !== themes.length) err(where, "repeated theme");
    for (const t of themes) if (!THEME_SET.has(t)) err(where, `unknown theme "${t}"`);
  }

  const sortKey = [info.order, chapter, start];
  if (prevKey && compare(sortKey, prevKey) < 0) err(where, "not in canonical book/chapter/verse order");
  prevKey = sortKey;

  const chKey = `${book}.${chapter}`;
  for (const o of byChapter.get(chKey) ?? []) {
    if (start <= o.end && o.start <= end) err(where, `overlaps ${o.id}`);
  }
  if (!byChapter.has(chKey)) byChapter.set(chKey, []);
  byChapter.get(chKey).push({ start, end, id });

  for (const tid of REQUIRED_TRANSLATIONS) {
    const data = loadBookFile(tid, book);
    if (!data) continue;
    const verses = data.chapters[chapter - 1];
    if (!Array.isArray(verses)) {
      err(where, `${tid}: chapter ${chapter} missing`);
      continue;
    }
    for (let v = start; v <= end; v++) {
      if (!verseText(tid, book, chapter, v)) err(where, `${tid}: verse ${chapter}:${v} missing or empty`);
    }
  }
  valid.push({ ...p, info });
});

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// --- Optional text dump for human review.
if (printTids.length) {
  for (const p of valid) {
    console.log(`\n== ${p.id}  [${p.themes.join(", ")}]`);
    for (const tid of printTids) {
      const words = [];
      for (let v = p.start; v <= p.end; v++) words.push(`(${v}) ${verseText(tid, p.book, p.chapter, v)}`);
      console.log(`  ${tid.toUpperCase()}: ${words.join(" ")}`);
    }
  }
  console.log("");
}

// --- List-level balance.
const total = list.length;
const pct = (n) => `${((100 * n) / Math.max(total, 1)).toFixed(1)}%`;
const ot = valid.filter((p) => p.info.testament === "OT").length;
const nt = valid.length - ot;
const themeCounts = Object.fromEntries(THEMES.map((t) => [t, 0]));
for (const p of valid) for (const t of p.themes ?? []) if (t in themeCounts) themeCounts[t]++;
const bookCounts = new Map();
for (const p of valid) bookCounts.set(p.book, (bookCounts.get(p.book) ?? 0) + 1);
const topBooks = [...bookCounts].sort((a, b) => b[1] - a[1]);

if (total < MIN_TOTAL) err("list", `only ${total} passages (need >= ${MIN_TOTAL})`);
if (ot / Math.max(total, 1) < MIN_OT_SHARE) err("list", `OT share ${pct(ot)} < ${MIN_OT_SHARE * 100}%`);
for (const [t, n] of Object.entries(themeCounts)) {
  if (n < MIN_PER_THEME) err("list", `theme "${t}" has ${n} passages (need >= ${MIN_PER_THEME})`);
}
for (const [b, n] of topBooks) {
  if (n / Math.max(total, 1) > MAX_BOOK_SHARE) err("list", `${b} is ${pct(n)} of the list (max ${MAX_BOOK_SHARE * 100}%)`);
}

console.log(`Passages: ${total}  (bibles: ${biblesDir})`);
console.log(`Testaments: OT ${ot} (${pct(ot)}), NT ${nt} (${pct(nt)})`);
console.log(`Books used: ${bookCounts.size}/66`);
console.log(`Top books: ${topBooks.slice(0, 8).map(([b, n]) => `${b} ${n} (${pct(n)})`).join(", ")}`);
console.log(`Themes: ${Object.entries(themeCounts).map(([t, n]) => `${t} ${n}`).join(", ")}`);
console.log(`Verses checked in: ${REQUIRED_TRANSLATIONS.join(", ")}`);

if (errors.length) {
  console.error(`\n${errors.length} error(s):`);
  for (const e of errors.slice(0, 200)) console.error(`  ${e}`);
  if (errors.length > 200) console.error(`  ... and ${errors.length - 200} more`);
  process.exit(1);
}
console.log("\nOK: all checks passed.");
