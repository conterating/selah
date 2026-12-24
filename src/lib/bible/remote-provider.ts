// Copyrighted translations: the browser talks ONLY to our own route handlers
// (/api/passage, /api/chapter), never to a third-party API. Text is cached in
// memory for this page session only (never persisted), and responses are
// marked no-store by the server so the service worker must not cache them.
// OWNER: data agent.
import type { ChapterText, PassageRef, PassageText, TranslationId } from "@/lib/types";
import type { BookId } from "./books";
import { BibleError, fetchJson, SharedLoader, type BibleProvider, type FetchOptions } from "./provider";
import { balanceQuotes } from "./quotes";
import { isValidChapter, isValidRef, passageId } from "./refs";

/** Must match MAX_BATCH in src/app/api/passage/route.ts. */
export const REMOTE_BATCH_SIZE = 20;

interface Pending {
  id: string;
  signal: AbortSignal;
  resolve: (p: PassageText) => void;
  reject: (err: unknown) => void;
}

export class RemoteProvider implements BibleProvider {
  private readonly passages: SharedLoader<PassageText>;
  private readonly chapters: SharedLoader<ChapterText>;
  private queue: Pending[] = [];

  /** @param balance apply balanceQuotes() to passages (registry `balanceQuotes`; off for copyrighted by default). */
  constructor(private readonly tid: TranslationId, private readonly balance = false) {
    // Loads enqueue into a per-tick batch so a prefetch of N passages is ceil(N/20) requests.
    this.passages = new SharedLoader((id, signal) => this.enqueue(id, signal), 200);
    this.chapters = new SharedLoader((key, signal) => {
      const [book, ch] = key.split(".");
      const qs = new URLSearchParams({ t: this.tid, book, ch });
      return fetchJson<ChapterText>(`/api/chapter?${qs}`, signal);
    }, 8);
  }

  async getPassages(refs: readonly PassageRef[], opts?: FetchOptions): Promise<PassageText[]> {
    for (const ref of refs) {
      if (!isValidRef(ref)) throw new BibleError("invalid", `Invalid passage reference ${JSON.stringify(ref)}`);
    }
    return Promise.all(refs.map((ref) => this.passages.get(passageId(ref), opts?.signal)));
  }

  getChapter(book: BookId, chapter: number, opts?: FetchOptions): Promise<ChapterText> {
    if (!isValidChapter(book, chapter)) {
      return Promise.reject(new BibleError("invalid", `Invalid chapter ${book} ${chapter}`));
    }
    return this.chapters.get(`${book}.${chapter}`, opts?.signal);
  }

  private enqueue(id: string, signal: AbortSignal): Promise<PassageText> {
    return new Promise((resolve, reject) => {
      if (this.queue.length === 0) queueMicrotask(() => this.flush());
      this.queue.push({ id, signal, resolve, reject });
    });
  }

  private flush() {
    const items = this.queue;
    this.queue = [];
    for (let i = 0; i < items.length; i += REMOTE_BATCH_SIZE) {
      void this.sendBatch(items.slice(i, i + REMOTE_BATCH_SIZE));
    }
  }

  private async sendBatch(batch: Pending[]) {
    // The batch request is aborted only when every passage in it was abandoned.
    const controller = new AbortController();
    let live = batch.length;
    for (const item of batch) {
      const onAbort = () => {
        item.reject(item.signal.reason);
        if (--live === 0) controller.abort();
      };
      if (item.signal.aborted) onAbort();
      else item.signal.addEventListener("abort", onAbort, { once: true });
    }
    if (live === 0) return;
    const qs = new URLSearchParams({ t: this.tid });
    for (const item of batch) qs.append("ref", item.id);
    try {
      const body = await fetchJson<{ passages: PassageText[] }>(`/api/passage?${qs}`, controller.signal);
      const byId = new Map(body.passages.map((p) => [passageId(p.ref), p]));
      for (const item of batch) {
        const p = byId.get(item.id);
        if (p) item.resolve(this.balance ? withBalancedQuotes(p) : p);
        else item.reject(new BibleError("not_found", `${item.id} missing from response`));
      }
    } catch (err) {
      for (const item of batch) item.reject(err);
    }
  }
}

function withBalancedQuotes(p: PassageText): PassageText {
  const texts = balanceQuotes(p.verses.map((v) => v.text));
  return { ...p, verses: p.verses.map((v, i) => ({ verse: v.verse, text: texts[i] })) };
}
