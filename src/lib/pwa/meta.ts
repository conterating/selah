// OWNER: PWA agent. Spread into the root layout's metadata/viewport.
import type { Metadata, Viewport } from "next";

/** Dark canvas; equals manifest background_color and the icon/splash background. */
export const PWA_BACKGROUND = "#ffffff";
export const PWA_THEME_DARK = "#16120f";
/** Light canvas (warm paper). Keep in step with the UI agent's light `canvas` token. */
export const PWA_THEME_LIGHT = "#ffffff";

// iOS startup images (portrait). [css width, css height, dpr]. Mirrors SPLASH in
// scripts/generate-icons.mjs, which writes public/icons/splash/splash-WxH.png.
const SPLASH: ReadonlyArray<readonly [number, number, number]> = [
  [440, 956, 3],
  [402, 874, 3],
  [430, 932, 3],
  [393, 852, 3],
  [428, 926, 3],
  [390, 844, 3],
  [375, 812, 3],
  [414, 896, 3],
  [414, 896, 2],
  [414, 736, 3],
  [375, 667, 2],
  [320, 568, 2],
  [1032, 1376, 2],
  [1024, 1366, 2],
  [834, 1210, 2],
  [834, 1194, 2],
  [820, 1180, 2],
  [810, 1080, 2],
  [768, 1024, 2],
];

const startupImage = SPLASH.map(([w, h, dpr]) => ({
  url: `/icons/splash/splash-${w * dpr}x${h * dpr}.png`,
  media:
    `(device-width: ${w}px) and (device-height: ${h}px) and ` +
    `(-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)`,
}));

export const pwaMetadata: Partial<Metadata> = {
  // app/manifest.ts already makes Next emit <link rel="manifest">; no `manifest` key needed.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/selah.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Selah",
    // "default" = dark status-bar text on the white app ("black-translucent"
    // draws white text, invisible on white).
    statusBarStyle: "default",
    startupImage,
  },
  formatDetection: { telephone: false },
  // Next emits only the standard `mobile-web-app-capable`; iOS still keys
  // apple-touch-startup-image (splash screens) off the legacy Apple tag.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const pwaViewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Content runs under the notch / home indicator; pad with env(safe-area-inset-*).
  viewportFit: "cover",
  // No maximumScale / userScalable: pinch-zoom stays available (accessibility).
  // The app defaults to light whatever the OS says; ThemeSync swaps this to
  // the dark canvas at runtime when the user picks dark.
  themeColor: PWA_THEME_LIGHT,
  colorScheme: "light dark",
};
