"use client";
// OWNER: UI/feed agent. Keeps <html data-theme> / --font-scale and the
// browser theme-color in step with settings (live, across tabs, and after
// React's dev Strict Mode remount clears attributes ThemeScript set).
import { useLayoutEffect } from "react";
import { settingsStore, useSettings } from "@/lib/store/settings";

export function ThemeSync() {
  // Subscribing re-runs the effect on change; the effect itself reads the
  // store directly so the hydration pass (which renders the server snapshot)
  // never paints the default theme over the saved one.
  const { colorScheme, fontScale } = useSettings();

  useLayoutEffect(() => {
    const s = settingsStore.get();
    const html = document.documentElement;
    html.setAttribute("data-theme", s.colorScheme);
    html.style.setProperty("--font-scale", String(s.fontScale));
    const canvas = getComputedStyle(html).getPropertyValue("--canvas").trim();
    if (canvas) {
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
        meta.content = canvas;
      }
    }
  }, [colorScheme, fontScale]);

  return null;
}
