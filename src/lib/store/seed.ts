// OWNER: UI/feed agent. Per-user shuffle seed.
// `selah:seed` is created once per browser profile so different people get
// different orders; `selah:sessions` counts feed sessions so each new session
// (new tab / relaunch) gets a fresh order while a reload inside the same tab
// session reproduces the same one.

function randomU32(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 2 ** 32) >>> 0;
  }
}

function readInt(storage: Storage, key: string): number | null {
  const raw = storage.getItem(key);
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Browser only. Returns a 32-bit seed for this user + session. */
export function getSessionSeed(): number {
  try {
    const ls = window.localStorage;
    const ss = window.sessionStorage;
    let user = readInt(ls, "selah:seed");
    if (user == null) {
      user = randomU32();
      ls.setItem("selah:seed", String(user));
    }
    let session = readInt(ss, "selah:session");
    if (session == null) {
      session = (readInt(ls, "selah:sessions") ?? 0) + 1;
      ls.setItem("selah:sessions", String(session));
      ss.setItem("selah:session", String(session));
    }
    return hash32(user, session);
  } catch {
    return randomU32();
  }
}

/** Mixes two 32-bit ints (murmur3 finalizer style). */
export function hash32(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Small fast deterministic PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
