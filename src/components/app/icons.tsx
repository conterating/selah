// OWNER: UI/feed agent. Minimal 24px line icons (inline SVG, no icon font).
// Decorative by default: the owning control carries the accessible name.
import type { SVGProps } from "react";

const PATHS = {
  heart:
    "M12 20.2c-.3 0-6.9-4.1-8.7-8.6C2 8.2 4.1 4.8 7.4 4.8c1.9 0 3.5 1 4.6 2.7 1.1-1.7 2.7-2.7 4.6-2.7 3.3 0 5.4 3.4 4.1 6.8-1.8 4.5-8.4 8.6-8.7 8.6Z",
  bookmark: "M6.5 3.8h11v16.7L12 16.6l-5.5 3.9Z",
  share: "M12 14.5V3.6M7.8 7.6 12 3.4l4.2 4.2M5.2 11.5v7.3c0 .9.7 1.6 1.6 1.6h10.4c.9 0 1.6-.7 1.6-1.6v-7.3",
  book: "M12 6.6c-1.8-1.3-4.3-2-7.6-2v13.9c3.3 0 5.8.7 7.6 2 1.8-1.3 4.3-2 7.6-2V4.6c-3.3 0-5.8.7-7.6 2Zm0 0v13.9",
  sliders: "M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20M15 9.6a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2ZM9 18.6a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2Z",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  chevronDown: "M7.5 10l4.5 4.5 4.5-4.5",
  feed: "M7 3.8h10c.7 0 1.2.5 1.2 1.2v11c0 .7-.5 1.2-1.2 1.2H7c-.7 0-1.2-.5-1.2-1.2V5c0-.7.5-1.2 1.2-1.2ZM8.5 20.4h7",
  check: "M5.5 12.5l4.2 4.2 8.8-9.4",
  /** Fermata arc (the app's mark); the dot is drawn separately. */
  fermata: "M4.2 15.2a7.8 7.8 0 0 1 15.6 0",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name, filled = false, size = 24, strokeWidth = 1.5, style, ...rest
}: { name: IconName; filled?: boolean; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      // Fill is always present and faded via fill-opacity so toggles can
      // transition (a fill of "none" can't animate).
      fill="currentColor"
      style={{ fillOpacity: filled ? 1 : 0, ...style }}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
      {name === "fermata" && <circle cx="12" cy="15.4" r="1.7" stroke="none" style={{ fillOpacity: 1 }} />}
    </svg>
  );
}
