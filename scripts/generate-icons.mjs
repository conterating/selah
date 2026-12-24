#!/usr/bin/env node
// OWNER: PWA agent.
// Generates Selah's icon set from one parametric fermata mark.
//
//   node scripts/generate-icons.mjs
//
// Writes (all committed; re-run only when the mark changes):
//   public/icons/selah.svg              master (rounded tile; also the SVG favicon)
//   public/icons/selah-maskable.svg     full-bleed variant used for maskable PNGs
//   public/icons/icon-{192,512}.png     manifest purpose "any"
//   public/icons/maskable-{192,512}.png manifest purpose "maskable" (mark inside 80% safe circle)
//   public/icons/apple-touch-icon.png   180x180, opaque
//   public/icons/favicon-{16,32}.png    small sizes use a heavier-weight mark
//   public/favicon.ico                  16+32 PNG-in-ICO (browsers probe /favicon.ico)
//   public/icons/splash/*.png           iOS startup images (portrait), see SPLASH below
//
// The mark: a fermata — the musical "hold / pause" sign, an arc over a dot —
// drawn as a calligraphic crescent (thick at the crown, tapering to fine ends).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ICONS = path.join(ROOT, "public", "icons");
const SPLASH_DIR = path.join(ICONS, "splash");

// Palette. CANVAS must equal manifest background_color/theme_color
// (src/app/manifest.ts) so the splash -> app transition is seamless.
export const CANVAS = "#16120f";
const CANVAS_LIFT = "#221b15"; // subtle radial lift behind the mark
const INK = "#ece5d3"; // warm ivory arc
const DOT = "#d4b47a"; // muted gold point of rest

// Mark geometry in a 512 design space, centred on (256, 256) before scaling.
// `weight` trades finesse for legibility at tiny sizes.
const WEIGHTS = {
  // dotDrop: dot centre relative to the arc's ends (+ = below them).
  regular: { rx: 136, ry: 128, crown: 30, end: 9, dotR: 22, dotDrop: 4 },
  bold: { rx: 162, ry: 150, crown: 58, end: 28, dotR: 42, dotDrop: 10 },
};

function markPaths(weight, scale) {
  const g = WEIGHTS[weight];
  // Vertical layout: crown top .. dot bottom, centred on 256.
  const total = g.ry + Math.max(g.end / 2, g.dotDrop + g.dotR); // crown top .. lowest point
  const top = 256 - total / 2;
  const base = top + g.ry; // y of the arc's ends
  const cx = 256;
  const ox = g.rx;
  const ix = g.rx - g.end;
  const iy = g.ry - g.crown;
  const arc =
    `M ${cx - ox} ${base} ` +
    `A ${ox} ${g.ry} 0 0 1 ${cx + ox} ${base} ` +
    `L ${cx + ix} ${base} ` +
    `A ${ix} ${iy} 0 0 0 ${cx - ix} ${base} Z`;
  const dotCy = base + g.dotDrop;
  const t = `translate(256 256) scale(${scale}) translate(-256 -256)`;
  return (
    `<g transform="${t}">` +
    // Tiny round caps soften the hairline ends.
    `<path d="${arc}" fill="${INK}"/>` +
    `<circle cx="${cx - ox + g.end / 2}" cy="${base}" r="${g.end / 2}" fill="${INK}"/>` +
    `<circle cx="${cx + ox - g.end / 2}" cy="${base}" r="${g.end / 2}" fill="${INK}"/>` +
    `<circle cx="${cx}" cy="${dotCy}" r="${g.dotR}" fill="${DOT}"/>` +
    `</g>`
  );
}

const defs =
  `<defs><radialGradient id="lift" cx="50%" cy="40%" r="62%">` +
  `<stop offset="0" stop-color="${CANVAS_LIFT}"/>` +
  `<stop offset="1" stop-color="${CANVAS}"/>` +
  `</radialGradient></defs>`;

/**
 * @param {object} o
 * @param {"rounded"|"square"} o.tile  rounded = transparent corners (purpose any);
 *                                     square = full bleed (maskable, apple, splash)
 * @param {number} o.scale             mark scale relative to the 512 design
 * @param {"regular"|"bold"} [o.weight]
 */
function iconSvg({ tile, scale, weight = "regular" }) {
  const bg =
    tile === "rounded"
      ? `<rect width="512" height="512" rx="114" fill="url(#lift)"/>`
      : `<rect width="512" height="512" fill="url(#lift)"/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">` +
    `<title>Selah</title>${defs}${bg}${markPaths(weight, scale)}</svg>\n`
  );
}

function splashSvg(w, h) {
  // Flat canvas (no gradient) so it matches the app's first paint exactly.
  const m = Math.min(w, h) * 0.4; // mark box size (mark itself is ~55% of the box)
  const s = m / 512;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<rect width="${w}" height="${h}" fill="${CANVAS}"/>` +
    `<g transform="translate(${(w - m) / 2} ${(h - m) / 2}) scale(${s})">${markPaths("regular", 1)}</g>` +
    `</svg>`
  );
}

// iOS startup images, portrait. [css width, css height, device pixel ratio].
// Keep in sync with SPLASH in src/lib/pwa/meta.ts (it imports nothing from here
// so the list is duplicated deliberately; the filenames encode the pixel size).
export const SPLASH = [
  [440, 956, 3], // iPhone 16 Pro Max
  [402, 874, 3], // iPhone 16 Pro
  [430, 932, 3], // iPhone 14/15 Pro Max, 15/16 Plus
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [390, 844, 3], // iPhone 12/13/14, 12/13 Pro
  [375, 812, 3], // iPhone X/XS/11 Pro, 12/13 mini
  [414, 896, 3], // iPhone XS Max, 11 Pro Max
  [414, 896, 2], // iPhone XR, 11
  [414, 736, 3], // iPhone 6/7/8 Plus
  [375, 667, 2], // iPhone 6/7/8, SE 2/3
  [320, 568, 2], // iPhone SE 1
  [1032, 1376, 2], // iPad Pro 13" (M4)
  [1024, 1366, 2], // iPad Pro 12.9"
  [834, 1210, 2], // iPad Pro 11" (M4)
  [834, 1194, 2], // iPad Pro 11"
  [820, 1180, 2], // iPad Air 10.9"
  [810, 1080, 2], // iPad 10.2"
  [768, 1024, 2], // iPad mini / 9.7"
];

async function png(svg, size, file, { opaque = false } = {}) {
  let img = sharp(Buffer.from(svg), { density: 72 * (size / 512) * 4 }).resize(size, size);
  if (opaque) img = img.flatten({ background: CANVAS });
  const buf = await img.png({ compressionLevel: 9, palette: false }).toBuffer();
  await writeFile(path.join(ICONS, file), buf);
  return buf;
}

/** Minimal ICO container holding PNG frames (supported by every current browser). */
function ico(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  const dir = Buffer.alloc(16 * frames.length);
  let offset = 6 + dir.length;
  frames.forEach(({ size, buf }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(buf.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, dir, ...frames.map((f) => f.buf)]);
}

async function main() {
  await mkdir(SPLASH_DIR, { recursive: true });

  const master = iconSvg({ tile: "rounded", scale: 1.08 });
  // Maskable: the mark's farthest point stays well inside the 40%-radius safe circle.
  const maskable = iconSvg({ tile: "square", scale: 0.92 });
  const apple = iconSvg({ tile: "square", scale: 0.96 });
  const small = iconSvg({ tile: "rounded", scale: 1.12, weight: "bold" });

  await writeFile(path.join(ICONS, "selah.svg"), master);
  await writeFile(path.join(ICONS, "selah-maskable.svg"), maskable);

  await png(master, 192, "icon-192.png");
  await png(master, 512, "icon-512.png");
  await png(maskable, 192, "maskable-192.png", { opaque: true });
  await png(maskable, 512, "maskable-512.png", { opaque: true });
  await png(apple, 180, "apple-touch-icon.png", { opaque: true });
  const f16 = await png(small, 16, "favicon-16.png");
  const f32 = await png(small, 32, "favicon-32.png");
  await writeFile(
    path.join(ROOT, "public", "favicon.ico"),
    ico([
      { size: 16, buf: f16 },
      { size: 32, buf: f32 },
    ]),
  );

  for (const [w, h, dpr] of SPLASH) {
    const pw = w * dpr;
    const ph = h * dpr;
    const buf = await sharp(Buffer.from(splashSvg(pw, ph)))
      .png({ compressionLevel: 9, palette: true, colours: 32 })
      .toBuffer();
    await writeFile(path.join(SPLASH_DIR, `splash-${pw}x${ph}.png`), buf);
  }
  console.log(`icons: wrote ${8 + SPLASH.length} PNGs, 2 SVGs and favicon.ico`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
