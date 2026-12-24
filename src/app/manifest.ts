// OWNER: PWA agent. Served by Next at /manifest.webmanifest (linked automatically).
import type { MetadataRoute } from "next";
import { PWA_BACKGROUND, PWA_THEME_LIGHT } from "@/lib/pwa/meta";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Selah",
    short_name: "Selah",
    description:
      "Pause and reflect. Scroll through Scripture, one passage at a time. Works offline.",
    lang: "en",
    dir: "ltr",
    // ?source=pwa lets analytics-free code tell launches apart if ever needed;
    // the service worker serves the cached "/" shell for it when offline.
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: PWA_BACKGROUND,
    theme_color: PWA_THEME_LIGHT,
    categories: ["books", "lifestyle", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/selah.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      {
        name: "Saved passages",
        short_name: "Saved",
        url: "/saved?source=pwa",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
