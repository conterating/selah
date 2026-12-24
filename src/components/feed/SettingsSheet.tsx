"use client";
// OWNER: UI/feed agent. Appearance, text size (live preview), install.
import Link from "next/link";
import { useId } from "react";
import { InstallButton } from "@/components/pwa/InstallButton";
import { Sheet } from "@/components/app/Sheet";
import { FONT_SCALES, updateSettings, useSettings, type ColorScheme } from "@/lib/store/settings";

const SIZE_NAMES = ["Small", "Default", "Large", "Larger", "Largest"];

function nearestStep(scale: number) {
  let best = 0;
  FONT_SCALES.forEach((s, i) => {
    if (Math.abs(s - scale) < Math.abs(FONT_SCALES[best] - scale)) best = i;
  });
  return best;
}

/** Light/dark switch as one soft cross-fade (View Transitions), else instant. */
function setColorScheme(scheme: ColorScheme) {
  const html = document.documentElement;
  const apply = () => {
    html.setAttribute("data-theme", scheme);
    updateSettings({ colorScheme: scheme });
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition !== "function" || reduce) {
    apply();
    return;
  }
  html.classList.add("vt-theme");
  const t = document.startViewTransition(apply);
  t.finished.finally(() => html.classList.remove("vt-theme"));
}

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const step = nearestStep(settings.fontScale);
  const sizeId = useId();

  return (
    <Sheet open={open} onClose={onClose} title="Settings">
      <div className="grid gap-7 pt-1">
        <fieldset className="grid gap-2.5">
          <legend className="label-quiet mb-3">Appearance</legend>
          <div className="seg">
            {(["dark", "light"] as const).map((scheme) => (
              <label key={scheme}>
                <input
                  type="radio"
                  name="color-scheme"
                  checked={settings.colorScheme === scheme}
                  onChange={() => setColorScheme(scheme)}
                />
                <span>{scheme === "dark" ? "Dark" : "Light"}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-2">
          <div className="flex items-baseline justify-between">
            <label htmlFor={sizeId} className="label-quiet">
              Text size
            </label>
            <span className="text-xs text-ink-muted" aria-hidden="true">{SIZE_NAMES[step]}</span>
          </div>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="font-serif text-sm text-ink-muted">A</span>
            <input
              id={sizeId}
              className="range"
              type="range"
              min={0}
              max={FONT_SCALES.length - 1}
              step={1}
              value={step}
              aria-valuetext={SIZE_NAMES[step]}
              onChange={(e) => updateSettings({ fontScale: FONT_SCALES[Number(e.target.value)] })}
            />
            <span aria-hidden="true" className="font-serif text-xl text-ink-muted">A</span>
          </div>
          <figure className="mt-1 rounded-2xl bg-canvas px-5 py-6 text-center shadow-[inset_0_0_0_1px_var(--line)]">
            <blockquote
              className="font-serif font-[360] leading-snug"
              style={{ fontSize: "calc(1.5rem * var(--font-scale))" }}
            >
              Be still, and know that I am God.
            </blockquote>
            <figcaption className="mt-2 font-serif text-sm italic text-accent">Psalms 46:10</figcaption>
          </figure>
        </div>

        <InstallButton className="min-h-11 w-full rounded-full bg-ink px-5 text-sm font-medium text-canvas" />

        <p className="text-xs text-ink-muted">
          <Link href="/copyright" className="underline underline-offset-2" onClick={onClose}>
            Translations &amp; copyright
          </Link>
        </p>
      </div>
    </Sheet>
  );
}
