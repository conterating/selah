// OWNER: UI/feed agent. User settings, persisted in `selah:settings`.
// Shape is fixed by the shared brief; ThemeScript reads the same key before
// first paint, so keep `colorScheme` / `fontScale` names in sync with it.
import { useSyncExternalStore } from "react";
import { DEFAULT_TRANSLATION } from "@/lib/bible";
import { THEMES, type Theme, type TranslationId } from "@/lib/types";
import { createPersistedStore } from "./persisted";

export type ColorScheme = "dark" | "light";

export interface Settings {
  translation: TranslationId;
  colorScheme: ColorScheme;
  fontScale: number;
  themeFilter: Theme | null;
}

export const SETTINGS_KEY = "selah:settings";
/** Discrete text-size steps offered in the settings sheet. */
export const FONT_SCALES = [0.85, 1, 1.15, 1.3, 1.45] as const;
export const FONT_SCALE_MIN = FONT_SCALES[0];
export const FONT_SCALE_MAX = FONT_SCALES[FONT_SCALES.length - 1];

export const DEFAULT_SETTINGS: Settings = {
  translation: DEFAULT_TRANSLATION,
  colorScheme: "light",
  fontScale: 1,
  themeFilter: null,
};

function normalize(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return DEFAULT_SETTINGS;
  const r = raw as Partial<Record<keyof Settings, unknown>>;
  const fontScale = typeof r.fontScale === "number" && Number.isFinite(r.fontScale)
    ? Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, r.fontScale))
    : DEFAULT_SETTINGS.fontScale;
  return {
    translation: typeof r.translation === "string" && r.translation
      ? r.translation : DEFAULT_SETTINGS.translation,
    colorScheme: r.colorScheme === "dark" ? "dark" : "light",
    fontScale,
    themeFilter: (THEMES as readonly unknown[]).includes(r.themeFilter)
      ? (r.themeFilter as Theme) : null,
  };
}

export const settingsStore = createPersistedStore<Settings>(
  SETTINGS_KEY, DEFAULT_SETTINGS, normalize,
);

export function useSettings(): Settings {
  return useSyncExternalStore(
    settingsStore.subscribe, settingsStore.get, settingsStore.getServerSnapshot,
  );
}

export function updateSettings(patch: Partial<Settings>): void {
  settingsStore.set((prev) => {
    const next = { ...prev, ...patch };
    const changed = (Object.keys(patch) as (keyof Settings)[]).some((k) => prev[k] !== next[k]);
    return changed ? next : prev;
  });
}
