"use client";
// OWNER: PWA agent. "Install app" action for the settings sheet.
// Renders only when installation is possible: a captured beforeinstallprompt
// (Chrome/Edge/Android) or iOS Safari (opens the Share > Add to Home Screen
// instructions rendered by <PwaRoot/>). Null when installed/standalone, on
// unsupported browsers, and during SSR/hydration.
import { openIosHint, promptInstall, usePwaState } from "@/lib/pwa/install-store";

export function InstallButton({ className }: { className?: string }) {
  const pwa = usePwaState();
  if (!pwa.ready || pwa.standalone || pwa.installed) return null;

  if (pwa.canPrompt) {
    return (
      <button type="button" className={className} onClick={() => void promptInstall()}>
        Install app
      </button>
    );
  }
  if (pwa.iosSafari) {
    return (
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={pwa.iosHintOpen}
        onClick={() => openIosHint(true)}
      >
        Install app
      </button>
    );
  }
  return null;
}
