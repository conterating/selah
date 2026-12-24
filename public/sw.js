/* Selah service worker. OWNER: PWA agent. Hand-written, no build step.
 *
 * Strategy (see also the table in the PWA report):
 *   navigations ............ network-first, NAV_TIMEOUT_MS, then cached shell ("/" or "/saved")
 *   RSC fetches ............ network-first (RSC_TIMEOUT_MS); fallback = exact cached payload
 *                            (cache.match respects Vary); else a non-RSC 503 so the Next router
 *                            falls back to a document navigation, which the shell answers
 *   /_next/static/** ....... cache-first (content-hashed, immutable)
 *   /bibles/** ............. cache-first, background refresh when older than BIBLE_MAX_AGE_MS
 *   icons, manifest ........ stale-while-revalidate (shell cache)
 *   /api/** ................ network-only, NEVER cached (copyrighted text: API.Bible/ESV/NET)
 *   cross-origin (incl. *.api.bible, pkg.api.bible/fumsV3.min.js) .. untouched, never cached;
 *                            only same-origin GETs are ever handled, opaque responses never stored
 *   everything else ........ untouched (browser default)
 *
 * Update flow: a new worker installs and WAITS. It activates when the page posts
 * {type:"SKIP_WAITING"} (user tapped "Update", or the app was just launched and the
 * user has not started reading yet), or naturally once every Selah window is closed.
 * The worker never reloads pages itself.
 *
 * Bump VERSION whenever this file's logic or SHELL_* lists change.
 */
const VERSION = "2";
const DEV = new URL(self.location.href).searchParams.get("dev") === "1";

const SHELL = `selah-shell-v${VERSION}`;
const RSC = `selah-rsc-v${VERSION}`;
// Stable names: hashed chunks and public-domain text stay valid across worker updates,
// so an older cached page never loses its chunks offline. Trimmed by count instead.
const STATIC = "selah-static";
const BIBLES = "selah-bibles";
const CURRENT = new Set([SHELL, RSC, STATIC, BIBLES]);

// Bundled public-domain translations whose feed text is precached for offline reading.
// Adding one = one entry here (the data agent writes /bibles/<id>/feed.json).
const PD_TRANSLATIONS = ["kjv", "web", "asv", "bsb"];

const SHELL_PAGES = ["/", "/saved"];
// Shell pages that may not exist in every build: precached best effort (404 tolerated).
const OPTIONAL_PAGES = ["/copyright"];
const SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icons/selah.svg",
  "/icons/favicon-32.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
// Best effort: a missing file must not fail install.
const OPTIONAL_DATA = PD_TRANSLATIONS.map((id) => `/bibles/${id}/feed.json`);

const NAV_TIMEOUT_MS = 3000;
const RSC_TIMEOUT_MS = 4000;
const BIBLE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_STATIC = 400;
const MAX_RSC = 60;
const MAX_BIBLES = 400;

// ---------------------------------------------------------------- lifecycle

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith("selah-") && !CURRENT.has(n))
          .map((n) => caches.delete(n)),
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => {});
      }
      // Safe: activation only happens on first install, on an explicit user/launch
      // request, or with no open clients, so claiming never swaps code mid-reading.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(warm(data.urls));
  }
});

async function precache() {
  const shell = await caches.open(SHELL);
  const reload = (u) => fetch(new Request(u, { cache: "reload", credentials: "same-origin" }));
  const required = async (u) => {
    const res = await reload(u);
    if (!res.ok) {
      discard(res);
      throw new Error(`[sw] precache ${u}: HTTP ${res.status}`);
    }
    return clean(res);
  };

  // Shell pages + the hashed assets they reference (scripts, CSS, fonts, and the
  // client chunks named inside the inline RSC payload). All required.
  const pages = await Promise.all(SHELL_PAGES.map(async (p) => [p, await required(p)]));
  const assets = await Promise.all(SHELL_ASSETS.map(async (u) => [u, await required(u)]));
  const statics = new Set();
  for (const [, res] of pages) {
    const html = await res.clone().text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) {
      statics.add(m[0].replace(/&amp;/g, "&"));
    }
  }
  const staticCache = await caches.open(STATIC);
  await Promise.all(
    [...statics].map(async (u) => {
      if (await staticCache.match(u)) return;
      await staticCache.put(u, await required(u));
    }),
  );
  await Promise.all([...pages, ...assets].map(([k, res]) => shell.put(k, res)));

  // Optional shell pages (e.g. /copyright): best effort, but their chunks join the static cache.
  await Promise.all(
    OPTIONAL_PAGES.map(async (p) => {
      try {
        const res = await reload(p);
        if (!res.ok || !isHtml(res)) {
          discard(res);
          return console.warn(`[sw] optional ${p}: HTTP ${res.status}`);
        }
        const page = await clean(res);
        const html = await page.clone().text();
        await Promise.all(
          [...html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)].map(async ([m]) => {
            const u = m.replace(/&amp;/g, "&");
            if (await staticCache.match(u)) return;
            const r = await reload(u);
            if (cacheable(r)) await staticCache.put(u, r);
            else discard(r);
          }),
        );
        await shell.put(p, page);
      } catch (err) {
        console.warn(`[sw] optional ${p}:`, err);
      }
    }),
  );

  // Public-domain feed text: best effort.
  const bibles = await caches.open(BIBLES);
  await Promise.all(
    OPTIONAL_DATA.map(async (u) => {
      try {
        const res = await reload(u);
        if (res.ok) await bibles.put(u, res);
        else {
          discard(res);
          console.warn(`[sw] optional ${u}: HTTP ${res.status}`);
        }
      } catch (err) {
        console.warn(`[sw] optional ${u}:`, err);
      }
    }),
  );
}

/** Cache same-origin assets the page loaded before this worker controlled it. */
async function warm(urls) {
  const jobs = [];
  for (const raw of urls.slice(0, 300)) {
    let url;
    try {
      url = new URL(raw, self.location.origin);
    } catch {
      continue;
    }
    if (url.origin !== self.location.origin || url.searchParams.has("_rsc")) continue;
    const name = isStatic(url) ? STATIC : isBible(url) ? BIBLES : isShellAsset(url) ? SHELL : null;
    if (!name) continue; // never /api, pages or anything unclassified
    jobs.push(
      (async () => {
        const cache = await caches.open(name);
        if (await cache.match(url.href, { ignoreVary: true })) return;
        const res = await fetch(url.href, { credentials: "same-origin" });
        if (cacheable(res)) await cache.put(url.href, await clean(res));
        else discard(res);
      })().catch(() => {}),
    );
  }
  await Promise.all(jobs);
  await trim(STATIC, MAX_STATIC);
}

// ---------------------------------------------------------------- routing

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  // Same-origin only. Cross-origin requests (API.Bible's FUMS script, *.api.bible,
  // fonts, anything else) go straight to the network and are never cached.
  if (url.origin !== self.location.origin) return;
  // Copyrighted-translation proxy and any other API: straight to the network.
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_next/webpack-hmr") || url.pathname.startsWith("/__nextjs")) return;

  if (req.mode === "navigate") {
    event.respondWith(navigation(event, url));
  } else if (isRsc(req, url)) {
    event.respondWith(rsc(event));
  } else if (isStatic(url)) {
    event.respondWith(DEV ? networkFirst(req, STATIC) : cacheFirst(req, STATIC, MAX_STATIC));
  } else if (isBible(url)) {
    event.respondWith(bible(event));
  } else if (isShellAsset(url)) {
    event.respondWith(staleWhileRevalidate(event, SHELL));
  }
});

const isRsc = (req, url) => req.headers.get("rsc") === "1" || url.searchParams.has("_rsc");
const isStatic = (url) => url.pathname.startsWith("/_next/static/");
const isBible = (url) => url.pathname.startsWith("/bibles/");
const isShellAsset = (url) =>
  url.pathname === "/manifest.webmanifest" ||
  url.pathname === "/favicon.ico" ||
  (url.pathname.startsWith("/icons/") && !url.pathname.startsWith("/icons/splash/"));

/** Which cached shell document can answer a navigation to `url` offline. */
function shellFor(url) {
  if (url.pathname === "/saved" || url.pathname.startsWith("/saved/")) return "/saved";
  if (url.pathname === "/") return "/"; // incl. /?p=<id> deep links and /?source=pwa
  if (OPTIONAL_PAGES.includes(url.pathname)) return url.pathname;
  return null;
}

/** Only refresh the stored shell from "plain" URLs, never from deep links. */
function isPlain(url) {
  for (const key of url.searchParams.keys()) if (key !== "source") return false;
  return true;
}

async function navigation(event, url) {
  const key = shellFor(url);
  const cache = await caches.open(SHELL);
  const network = (async () => {
    const preloaded = await event.preloadResponse;
    const res = preloaded || (await fetch(event.request));
    if (key && isPlain(url) && res.ok && isHtml(res)) {
      const copy = await clean(res.clone());
      event.waitUntil(cache.put(key, copy).catch(() => {}));
    }
    return res;
  })();

  const cached = key ? await cache.match(key, { ignoreVary: true }) : undefined;
  if (!cached) {
    try {
      return await network;
    } catch {
      return (await cache.match("/", { ignoreVary: true })) ? offlinePage(true) : offlinePage(false);
    }
  }
  try {
    return await timeout(network, NAV_TIMEOUT_MS);
  } catch {
    event.waitUntil(network.catch(() => {})); // let a slow response still refresh the cache
    return cached;
  }
}

async function rsc(event) {
  const req = event.request;
  const cache = await caches.open(RSC);
  try {
    const res = await timeout(fetch(req), RSC_TIMEOUT_MS);
    const type = res.headers.get("content-type") || "";
    if (res.ok && type.startsWith("text/x-component")) {
      const copy = res.clone();
      event.waitUntil(
        cache
          .put(req, copy)
          .then(() => trim(RSC, MAX_RSC))
          .catch(() => {}),
      );
    }
    return res;
  } catch {
    // Exact URL (the _rsc param hashes the router headers) and Vary-respecting match.
    const hit = await cache.match(req);
    if (hit) return hit;
    // Not an RSC response => the Next router does a hard navigation to the URL,
    // which navigation() serves from the cached shell.
    return new Response("offline", {
      status: 503,
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }
}

async function cacheFirst(req, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (cacheable(res)) {
    await cache.put(req, res.clone()).catch(() => {});
    trim(name, max);
  }
  return res;
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req);
    if (cacheable(res)) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

async function bible(event) {
  const req = event.request;
  const cache = await caches.open(BIBLES);
  const refresh = () =>
    fetch(req, { cache: "no-cache" }).then(async (res) => {
      if (cacheable(res)) {
        await cache.put(req, res.clone());
        await trim(BIBLES, MAX_BIBLES);
      }
      return res;
    });

  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) {
    const date = Date.parse(hit.headers.get("date") || "");
    if (!(date > Date.now() - BIBLE_MAX_AGE_MS)) event.waitUntil(refresh().catch(() => {}));
    return hit;
  }
  try {
    return await refresh();
  } catch (err) {
    const loose = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
    if (loose) return loose;
    throw err;
  }
}

async function staleWhileRevalidate(event, name) {
  const req = event.request;
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
  const update = fetch(req).then(async (res) => {
    if (cacheable(res)) await cache.put(new URL(req.url).pathname, await clean(res.clone()));
    return res;
  });
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return hit;
  }
  return update;
}

// ---------------------------------------------------------------- helpers

function timeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

// Same-origin 200s only: opaque / cors (cross-origin) responses are never stored.
const cacheable = (res) =>
  !!res &&
  res.status === 200 &&
  (res.type === "basic" || res.type === "default") &&
  new URL(res.url || self.location.href).origin === self.location.origin;
const isHtml = (res) => (res.headers.get("content-type") || "").includes("text/html");

/**
 * Always release bodies we won't use: Chrome keeps the connection busy until an
 * unread body is drained, and a few of them stall every later fetch.
 */
function discard(res) {
  res.body?.cancel().catch(() => {});
}

/** Redirected responses cannot answer navigations; rebuild them as plain responses. */
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function offlinePage(hasShell) {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#ffffff"><title>Selah · Offline</title>
<style>html,body{height:100%;margin:0;background:#ffffff;color:#0d0d0d;font:16px/1.5 system-ui,sans-serif}
main{min-height:100%;display:grid;place-content:center;text-align:center;padding:24px}
a{color:#7a5212}</style></head><body><main><p>You're offline.</p>
${hasShell ? '<p><a href="/">Return to the feed</a></p>' : "<p>Connect once to save Selah for offline reading.</p>"}
</main></body></html>`;
  return new Response(body, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
