// OWNER: PWA agent. Service worker registration + quiet update flow.
"use client";

import { setUpdateReady } from "./install-store";

const ENABLED =
  process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_SW_DEV === "1";
const IS_DEV = process.env.NODE_ENV !== "production";
const UPDATE_CHECK_MS = 30 * 60 * 1000;

let registration: ServiceWorkerRegistration | null = null;
let reloadOnControllerChange = false;
let engaged = false;

/** Called by PwaRoot once the reader moves past the first card. */
export function markEngaged() {
  engaged = true;
}

export function registerServiceWorker(): () => void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => {};
  const sw = navigator.serviceWorker;

  if (!ENABLED) {
    // `next dev` without NEXT_PUBLIC_SW_DEV=1: remove a worker left over from a
    // production run on the same origin so it can't serve stale dev assets.
    sw.getRegistrations()
      .then((regs) => regs.forEach((r) => r.active?.scriptURL.endsWith("/sw.js") && r.unregister()))
      .catch(() => {});
    return () => {};
  }

  let lastCheck = Date.now();
  const onVisible = () => {
    if (document.visibilityState !== "visible" || !registration) return;
    if (Date.now() - lastCheck < UPDATE_CHECK_MS) return;
    lastCheck = Date.now();
    registration.update().catch(() => {});
  };
  const onControllerChange = () => {
    if (reloadOnControllerChange) window.location.reload();
  };

  const start = async () => {
    try {
      const reg = await sw.register(IS_DEV ? "/sw.js?dev=1" : "/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      registration = reg;

      // A worker left waiting by a previous session: this is the "next launch".
      // Activate it before the reader starts, without reloading (the page itself
      // was just fetched network-first, so it is already current when online).
      if (reg.waiting && sw.controller) {
        if (!engaged) reg.waiting.postMessage({ type: "SKIP_WAITING" });
        else setUpdateReady(true);
      }

      reg.addEventListener("updatefound", () => {
        const next = reg.installing;
        next?.addEventListener("statechange", () => {
          // Only an *update* if a worker already controls this page.
          if (next.state === "installed" && sw.controller) setUpdateReady(true);
        });
      });

      await sw.ready;
      warmCache();
    } catch (err) {
      console.warn("[selah] service worker registration failed", err);
    }
  };

  sw.addEventListener("controllerchange", onControllerChange);
  document.addEventListener("visibilitychange", onVisible);
  if (document.readyState === "complete") void start();
  else window.addEventListener("load", () => void start(), { once: true });

  return () => {
    sw.removeEventListener("controllerchange", onControllerChange);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** User tapped "Update": activate the waiting worker, then reload once it controls us. */
export function applyUpdate() {
  const waiting = registration?.waiting;
  setUpdateReady(false);
  if (!waiting) {
    window.location.reload();
    return;
  }
  reloadOnControllerChange = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
}

/**
 * Assets fetched before the worker took control (first visit) never passed
 * through it. Hand their URLs over so they're cached too. The worker itself
 * decides what is cacheable (never /api/**).
 */
function warmCache() {
  const target = navigator.serviceWorker.controller ?? registration?.active;
  if (!target) return;
  const origin = window.location.origin;
  const urls = new Set<string>();
  for (const entry of performance.getEntriesByType("resource")) urls.add(entry.name);
  document
    .querySelectorAll<HTMLLinkElement | HTMLScriptElement>("script[src], link[href]")
    .forEach((el) => urls.add(el instanceof HTMLScriptElement ? el.src : el.href));
  const sameOrigin = [...urls].filter((u) => u.startsWith(origin + "/") && !u.includes("/api/"));
  target.postMessage({ type: "CACHE_URLS", urls: sameOrigin });
}
