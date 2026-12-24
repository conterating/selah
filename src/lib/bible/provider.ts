// Provider contract + shared client utilities. OWNER: data agent.
import type { ChapterText, PassageRef, PassageText } from "@/lib/types";
import type { BookId } from "./books";

export interface FetchOptions {
  signal?: AbortSignal;
}

/** One instance per translation. Implementations: StaticProvider, RemoteProvider. */
export interface BibleProvider {
  /** Must preserve input order; rejects if any ref cannot be resolved. */
  getPassages(refs: readonly PassageRef[], opts?: FetchOptions): Promise<PassageText[]>;
  getChapter(book: BookId, chapter: number, opts?: FetchOptions): Promise<ChapterText>;
}

export type BibleErrorCode =
  | "invalid" // malformed ref/book/chapter
  | "not_found" // ref outside the translation's text
  | "unknown_translation"
  | "not_configured" // remote translation without server config
  | "offline" // network unavailable and nothing cached
  | "unavailable"; // server/upstream failure

/** Thrown by the data layer. Aborts are NOT wrapped: they reject with the signal's reason (AbortError). */
export class BibleError extends Error {
  readonly code: BibleErrorCode;
  readonly status?: number;
  constructor(code: BibleErrorCode, message: string, status?: number) {
    super(message);
    this.name = "BibleError";
    this.code = code;
    this.status = status;
  }
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError");
}

/** fetch + JSON with consistent errors. Plain fetch so the service worker can serve/cache it. */
export async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { accept: "application/json" } });
  } catch (err) {
    if (signal.aborted || isAbortError(err)) throw err;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    throw new BibleError(offline ? "offline" : "unavailable", `Network error loading ${url}`);
  }
  if (!res.ok) {
    let code: BibleErrorCode = res.status === 404 ? "not_found" : "unavailable";
    let message = `HTTP ${res.status} loading ${url}`;
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      if (body.error?.code === "not_configured" || body.error?.code === "invalid") code = body.error.code;
      if (body.error?.message) message = body.error.message;
    } catch {
      // non-JSON error body (e.g. static 404 page)
    }
    throw new BibleError(code, message, res.status);
  }
  return (await res.json()) as T;
}

interface Entry<T> {
  promise: Promise<T>;
  controller: AbortController;
  /** Waiters that passed a signal and are still waiting. */
  waiters: number;
  /** A waiter without a signal joined: never abort the shared request. */
  pinned: boolean;
  done: boolean;
}

/**
 * Keyed, de-duplicated, in-memory cached async loader.
 * - Concurrent get(key) calls share one request.
 * - Each caller's AbortSignal only rejects that caller; the shared request is
 *   aborted (and forgotten) only once every caller that is waiting has aborted.
 * - Failures are not cached (next call retries). Successes are kept, LRU-capped.
 */
export class SharedLoader<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly load: (key: string, signal: AbortSignal) => Promise<T>,
    private readonly maxEntries = 64,
  ) {}

  get(key: string, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    let e = this.entries.get(key);
    if (e) {
      // refresh LRU position
      this.entries.delete(key);
      this.entries.set(key, e);
    } else {
      e = this.start(key);
    }
    const entry = e;
    if (entry.done) return entry.promise;
    if (!signal) {
      entry.pinned = true;
      return entry.promise;
    }
    entry.waiters++;
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        entry.waiters--;
        if (entry.waiters === 0 && !entry.pinned && !entry.done) {
          entry.controller.abort(signal.reason);
          if (this.entries.get(key) === entry) this.entries.delete(key);
        }
        reject(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      entry.promise.then(
        (v) => { signal.removeEventListener("abort", onAbort); entry.waiters--; resolve(v); },
        (err) => { signal.removeEventListener("abort", onAbort); entry.waiters--; reject(err); },
      );
    });
  }

  private start(key: string): Entry<T> {
    const controller = new AbortController();
    const entry = { controller, waiters: 0, pinned: false, done: false } as Entry<T>;
    entry.promise = this.load(key, controller.signal).then(
      (v) => {
        entry.done = true;
        this.evict();
        return v;
      },
      (err) => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
        throw err;
      },
    );
    entry.promise.catch(() => {}); // rejections are delivered to waiters; avoid unhandled noise
    this.entries.set(key, entry);
    return entry;
  }

  private evict() {
    if (this.entries.size <= this.maxEntries) return;
    for (const [k, e] of this.entries) {
      if (this.entries.size <= this.maxEntries) break;
      if (e.done) this.entries.delete(k);
    }
  }
}
