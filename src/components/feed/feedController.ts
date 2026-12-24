// OWNER: UI/feed agent.
// Session queue for the feed, kept outside React (read with
// useSyncExternalStore) so scroll handlers can drive it without re-render
// churn, and so Activity (cacheComponents keeps hidden routes mounted)
// preserves it across tab switches.
//
// Rules:
//  - Session-level seeded shuffle of the curated pool (filtered by theme).
//  - No passage repeats within a session until the pool is exhausted; then a
//    new cycle starts, keeping the last few shown out of its opening stretch
//    so the boundary never repeats.
//  - Changing the filter keeps everything up to the current card and rebuilds
//    what comes after it.
import type { Theme } from "@/lib/types";
import { mulberry32 } from "@/lib/store/seed";
import { poolFor } from "./passages";

export interface FeedSnapshot {
  readonly items: readonly string[];
  readonly active: number;
  /** Bumped when the view must jump (deep link opened while mounted). */
  readonly jump: { readonly index: number; readonly token: number } | null;
}

/** How far ahead of the active card the queue is materialized. */
const LOOKAHEAD = 16;

export class FeedController {
  private readonly rng: () => number;
  private pool: string[];
  private poolSet: Set<string>;
  /** Ids shown or queued in the current cycle. */
  private used = new Set<string>();
  /** Shuffled candidates not yet queued. */
  private order: string[] = [];
  private snap: FeedSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(seed: number, filter: Theme | null, startId: string | null) {
    this.rng = mulberry32(seed);
    this.pool = poolFor(filter);
    this.poolSet = new Set(this.pool);
    const items: string[] = [];
    if (startId) {
      items.push(startId);
      this.used.add(startId);
    }
    this.snap = { items, active: 0, jump: null };
    this.fill(items, LOOKAHEAD);
    this.snap = { items, active: 0, jump: null };
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getSnapshot = () => this.snap;

  private commit(next: FeedSnapshot) {
    this.snap = next;
    for (const l of this.listeners) l();
  }

  private shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** Builds the next batch of candidates, starting a new cycle if needed. */
  private refill(recentlyShown: readonly string[]) {
    let candidates = this.pool.filter((id) => !this.used.has(id));
    if (candidates.length > 0) {
      this.order = this.shuffle(candidates);
      return;
    }
    // Pool exhausted: new cycle. Keep the tail of what was just shown out of
    // the opening stretch of the new cycle.
    this.used = new Set();
    if (this.pool.length === 0) return;
    const guard = Math.min(8, Math.floor(this.pool.length / 2));
    const tail = new Set(guard > 0 ? recentlyShown.slice(-guard) : []);
    candidates = this.shuffle(this.pool.filter((id) => !tail.has(id)));
    const held = this.shuffle(this.pool.filter((id) => tail.has(id)));
    for (const id of held) {
      const lo = Math.max(guard, Math.floor(candidates.length / 2));
      const at = lo + Math.floor(this.rng() * (candidates.length - lo + 1));
      candidates.splice(at, 0, id);
    }
    this.order = candidates;
  }

  private fill(items: string[], length: number) {
    let guard = 0;
    while (items.length < length && guard++ < length * 4) {
      if (this.order.length === 0) this.refill(items);
      const id = this.order.pop();
      if (id === undefined) return; // empty pool
      if (this.used.has(id)) continue;
      // Never place the same passage twice in a row (e.g. a 1-item pool).
      if (items.length > 0 && items[items.length - 1] === id && this.pool.length > 1) continue;
      this.used.add(id);
      items.push(id);
    }
  }

  setActive(index: number) {
    const { items, active } = this.snap;
    const i = Math.max(0, Math.min(index, items.length - 1));
    if (i === active && items.length >= i + LOOKAHEAD) return;
    let nextItems = items;
    if (items.length < i + LOOKAHEAD) {
      const grown = items.slice();
      this.fill(grown, i + LOOKAHEAD);
      nextItems = grown;
    }
    this.commit({ ...this.snap, items: nextItems, active: i });
  }

  setFilter(filter: Theme | null) {
    this.pool = poolFor(filter);
    this.poolSet = new Set(this.pool);
    const { items, active } = this.snap;
    const kept = items.slice(0, active + 1);
    // Un-queue everything after the current card so it can come back later.
    for (const id of items.slice(active + 1)) this.used.delete(id);
    this.order = [];
    this.fill(kept, active + 1 + LOOKAHEAD);
    this.commit({ ...this.snap, items: kept });
  }

  /** Shows `id` right after the current card and jumps to it. */
  openPassage(id: string) {
    const { items, active } = this.snap;
    if (items[active] === id) {
      this.commit({ ...this.snap, jump: { index: active, token: Date.now() } });
      return;
    }
    const before = items.slice(0, active + 1);
    const after = items.slice(active + 1).filter((x) => x !== id);
    const next = [...before, id, ...after];
    this.used.add(id);
    this.fill(next, active + 2 + LOOKAHEAD);
    this.commit({ items: next, active: active + 1, jump: { index: active + 1, token: Date.now() } });
  }

  /** True if the id belongs to the current (filtered) pool. */
  inPool(id: string) {
    return this.poolSet.has(id);
  }
}
