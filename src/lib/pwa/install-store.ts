// OWNER: PWA agent. Shared install/update state for <PwaRoot/> and <InstallButton/>.
// A tiny external store (useSyncExternalStore) so every consumer agrees.
"use client";

import { useSyncExternalStore } from "react";

/** Chrome/Edge/Samsung `beforeinstallprompt` event (not in lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface PwaState {
  /** Client checks have run (false during SSR + hydration). */
  ready: boolean;
  /** Running as an installed app (display-mode standalone / iOS navigator.standalone). */
  standalone: boolean;
  /** iOS/iPadOS Safari proper, where Share > Add to Home Screen is the install path. */
  iosSafari: boolean;
  /** A deferred `beforeinstallprompt` is held; `promptInstall()` will work. */
  canPrompt: boolean;
  /** `appinstalled` fired this session. */
  installed: boolean;
  /** The iOS "Share > Add to Home Screen" panel is open. */
  iosHintOpen: boolean;
  /** Whether the iOS panel was opened by the user (focus it) or automatically (don't). */
  iosHintUserOpened: boolean;
  /** A new service worker is installed and waiting. */
  updateReady: boolean;
}

export const HINT_KEY = "selah:install-hint";

const SERVER: PwaState = {
  ready: false,
  standalone: false,
  iosSafari: false,
  canPrompt: false,
  installed: false,
  iosHintOpen: false,
  iosHintUserOpened: false,
  updateReady: false,
};

let state: PwaState = SERVER;
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<PwaState>) {
  const next = { ...state, ...patch };
  if ((Object.keys(patch) as (keyof PwaState)[]).every((k) => next[k] === state[k])) return;
  state = next;
  listeners.forEach((l) => l());
}

function detectStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches
  );
}

// Other iOS browsers and in-app web views (they lack a usable Add to Home Screen
// flow, or present it differently). WKWebView in-app browsers usually also lack "Safari/".
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|LinkedInApp|Snapchat|Pinterest|WhatsApp|MicroMessenger|TikTok|musical_ly/i;

function detectIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari\//.test(ua) && !NOT_SAFARI.test(ua);
}

let initialized = false;
function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep the browser's mini-infobar quiet; we offer our own
    deferred = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    set({ canPrompt: false, installed: true, iosHintOpen: false });
    writeHint("installed");
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", () => {
    set({ standalone: detectStandalone() });
  });
}

// Attach listeners as soon as this module loads on the client: the event can
// fire before any component mounts.
init();

function subscribe(cb: () => void) {
  init();
  listeners.add(cb);
  if (!state.ready) {
    // First subscriber after hydration: run the UA / display-mode checks.
    queueMicrotask(() =>
      set({ ready: true, standalone: detectStandalone(), iosSafari: detectIosSafari() }),
    );
  }
  return () => {
    listeners.delete(cb);
  };
}

export function usePwaState(): PwaState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER,
  );
}

export function getPwaState(): PwaState {
  return state;
}

// ---------------------------------------------------------------- actions

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const evt = deferred;
  if (!evt) return "unavailable";
  deferred = null; // a prompt can be used once
  set({ canPrompt: false });
  try {
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    writeHint(outcome === "accepted" ? "installed" : "dismissed");
    return outcome;
  } catch {
    return "unavailable";
  }
}

export function openIosHint(userOpened: boolean) {
  set({ iosHintOpen: true, iosHintUserOpened: userOpened });
}

export function closeIosHint() {
  set({ iosHintOpen: false });
  writeHint("dismissed");
}

export function setUpdateReady(updateReady: boolean) {
  set({ updateReady });
}

// ---------------------------------------------------------------- persistence

type HintState = "shown" | "dismissed" | "installed";

export function readHint(): HintState | null {
  try {
    const raw = localStorage.getItem(HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: HintState };
    return parsed.state ?? null;
  } catch {
    return null;
  }
}

export function writeHint(s: HintState) {
  try {
    localStorage.setItem(HINT_KEY, JSON.stringify({ state: s, at: Date.now() }));
  } catch {
    /* private mode / quota: the hint may show again, which is harmless */
  }
}
