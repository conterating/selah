// Root layout. OWNER: integrator. Agents plug in via the imported modules:
//  - UI agent:  AppShell, ThemeScript, globals.css
//  - PWA agent: pwaMetadata, pwaViewport, PwaRoot
import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Newsreader } from "next/font/google";
import { AppShell } from "@/components/app/AppShell";
import { ThemeScript } from "@/components/app/ThemeScript";
import { PwaRoot } from "@/components/pwa/PwaRoot";
import { pwaMetadata, pwaViewport } from "@/lib/pwa/meta";
import "./globals.css";

const serif = Newsreader({
  variable: "--font-serif",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const sans = Instrument_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Selah",
  description: "Pause and reflect. Scroll through Scripture, one verse at a time.",
  applicationName: "Selah",
  ...pwaMetadata,
};

export const viewport: Viewport = {
  ...pwaViewport,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${serif.variable} ${sans.variable} antialiased`}
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <PwaRoot />
      </body>
    </html>
  );
}
