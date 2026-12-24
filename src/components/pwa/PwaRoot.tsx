"use client";
// OWNER: PWA agent. Registers the service worker and renders the quiet PWA
// toasts: "update ready", the one-time iOS "Share > Add to Home Screen" hint,
// and the Android/Chrome install toast. Nothing renders on first paint.
import { useEffect, useRef, useState } from "react";
import {
  closeIosHint,
  openIosHint,
  promptInstall,
  readHint,
  usePwaState,
  writeHint,
} from "@/lib/pwa/install-store";
import { applyUpdate, markEngaged, registerServiceWorker } from "@/lib/pwa/sw-client";

/** Card index (0-based) after which the reader counts as engaged. */
const ENGAGED_AT = 3;

export function PwaRoot() {
  const pwa = usePwaState();
  const [androidOpen, setAndroidOpen] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [engaged, setEngaged] = useState(false);

  useEffect(() => registerServiceWorker(), []);

  useEffect(() => {
    const onView = (e: Event) => {
      const index = (e as CustomEvent<{ index?: number }>).detail?.index ?? 0;
      if (index >= 1) markEngaged();
      if (index >= ENGAGED_AT) setEngaged(true);
    };
    window.addEventListener("selah:card-view", onView);
    return () => window.removeEventListener("selah:card-view", onView);
  }, []);

  // Auto-offer installation once, after engagement. Re-evaluated when a
  // beforeinstallprompt arrives late. The once-only flag lives in localStorage.
  useEffect(() => {
    if (!engaged || !pwa.ready || pwa.standalone || pwa.installed || readHint()) return;
    if (pwa.iosSafari) {
      writeHint("shown");
      openIosHint(false);
    } else if (pwa.canPrompt) {
      writeHint("shown");
      // Deferred to a task so the toast mounts outside this effect's commit.
      const t = window.setTimeout(() => setAndroidOpen(true), 0);
      return () => window.clearTimeout(t);
    }
  }, [engaged, pwa.ready, pwa.standalone, pwa.installed, pwa.iosSafari, pwa.canPrompt]);

  const showUpdate = pwa.updateReady && !updateDismissed;
  const showIos = !showUpdate && pwa.iosHintOpen && !pwa.standalone;
  const showAndroid = !showUpdate && !showIos && androidOpen && pwa.canPrompt && !pwa.installed;

  return (
    <>
      <style>{FALLBACK_CSS}</style>
      {showUpdate && (
        <Dock>
          <Card role="status" ariaLabel="Update available">
            <p className="flex-1 text-sm leading-snug">A new version of Selah is ready.</p>
            <TextButton onClick={() => setUpdateDismissed(true)} muted>
              Later
            </TextButton>
            <TextButton onClick={applyUpdate}>Update</TextButton>
          </Card>
        </Dock>
      )}
      {showIos && <IosHint focusOnOpen={pwa.iosHintUserOpened} />}
      {showAndroid && (
        <Dock>
          <Card role="status" ariaLabel="Install Selah">
            <p className="flex-1 text-sm leading-snug">
              Install Selah for quick, offline reading.
            </p>
            <TextButton
              onClick={() => {
                setAndroidOpen(false);
                void promptInstall();
              }}
            >
              Install
            </TextButton>
            <CloseButton
              onClick={() => {
                writeHint("dismissed");
                setAndroidOpen(false);
              }}
            />
          </Card>
        </Dock>
      )}
    </>
  );
}

function IosHint({ focusOnOpen }: { focusOnOpen: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (focusOnOpen) ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeIosHint();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (focusOnOpen && previous?.isConnected) previous.focus();
    };
  }, [focusOnOpen]);

  return (
    <Dock>
      <div
        ref={ref}
        role="dialog"
        aria-modal="false"
        aria-labelledby="selah-ios-hint-title"
        aria-describedby="selah-ios-hint-body"
        tabIndex={-1}
        className="selah-pwa-card selah-pwa-enter bg-surface text-ink border-line font-sans relative rounded-2xl border p-4 pr-12 shadow-lg outline-none"
      >
        <h2 id="selah-ios-hint-title" className="text-[0.95rem] font-medium">
          Add Selah to your Home Screen
        </h2>
        <p id="selah-ios-hint-body" className="selah-pwa-muted text-ink-muted mt-1 text-sm leading-relaxed">
          Tap <ShareGlyph /> <span className="font-medium">Share</span> in Safari&rsquo;s toolbar, then
          choose <AddGlyph /> <span className="font-medium">Add to Home Screen</span>. Selah then opens
          full-screen and works offline.
        </p>
        <div className="absolute top-2 right-2">
          <CloseButton onClick={closeIosHint} />
        </div>
      </div>
    </Dock>
  );
}

// ---------------------------------------------------------------- primitives

function Dock({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-3"
      style={{ bottom: "calc(var(--nav-h, 56px) + env(safe-area-inset-bottom, 0px) + 12px)" }}
    >
      <div className="pointer-events-auto w-full max-w-[400px]">{children}</div>
    </div>
  );
}

function Card({
  children,
  role,
  ariaLabel,
}: {
  children: React.ReactNode;
  role: "status";
  ariaLabel: string;
}) {
  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className="selah-pwa-card selah-pwa-enter bg-surface text-ink border-line font-sans flex items-center gap-2 rounded-2xl border py-2 pr-2 pl-4 shadow-lg"
    >
      {children}
    </div>
  );
}

function TextButton({
  children,
  onClick,
  muted = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "min-h-11 shrink-0 cursor-pointer rounded-full px-3 text-sm font-medium transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 " +
        (muted ? "selah-pwa-muted text-ink-muted" : "selah-pwa-accent text-accent")
      }
    >
      {children}
    </button>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Dismiss"
      className="selah-pwa-muted text-ink-muted inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

/** iOS share glyph: a tray with an arrow leaving it. */
function ShareGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1.15em"
      height="1.15em"
      aria-hidden="true"
      className="inline-block -translate-y-[0.15em] align-middle"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8.5 9.5H7a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2h-1.5" />
      <path d="M12 14V3M8.5 6.5L12 3l3.5 3.5" />
    </svg>
  );
}

/** iOS "Add to Home Screen" glyph: plus in a rounded square. */
function AddGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1.05em"
      height="1.05em"
      aria-hidden="true"
      className="inline-block -translate-y-[0.1em] align-middle"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    >
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

// Fallbacks for when the design tokens (bg-surface, text-ink, ...) aren't
// defined. They sit in @layer base, so real token utilities (@layer utilities)
// always win once globals.css provides them. Plus the enter motion.
const FALLBACK_CSS = `
@layer base {
  .selah-pwa-card { background: #1a1b1f; color: #ece5d3; border-color: rgb(236 229 211 / 0.12); }
  html[data-theme="light"] .selah-pwa-card { background: #fffdf8; color: #1d1c1a; border-color: rgb(29 28 26 / 0.12); }
  .selah-pwa-muted { color: color-mix(in srgb, currentColor 70%, transparent); }
  .selah-pwa-accent { color: #d4b47a; }
  html[data-theme="light"] .selah-pwa-accent { color: #8a6a2e; }
}
@keyframes selah-pwa-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.selah-pwa-enter { animation: selah-pwa-in 360ms cubic-bezier(.2,.7,.2,1) both; }
@media (prefers-reduced-motion: reduce) { .selah-pwa-enter { animation: selah-pwa-fade 1ms both; } }
@keyframes selah-pwa-fade { from { opacity: 0; } to { opacity: 1; } }
`;
