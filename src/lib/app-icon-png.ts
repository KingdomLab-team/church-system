// Built-in fallback app icon, rendered as a PNG with no image dependency.
//
// A church that has not uploaded an icon yet still needs a valid, installable
// manifest (Chrome requires 192 + 512 PNGs; iOS wants a PNG apple-touch-icon,
// it ignores SVG). So we draw one: a rounded tile in the brand color with the
// church initials in a 5x7 block font, then encode it as PNG by hand (zlib
// deflate + CRC32). Server-only (uses node:zlib); see `routes/app-icon.$size.ts`.

import { deflateSync } from "node:zlib";
import { hexToRgb } from "@/lib/theme";

// 5x7 glyphs, one number per row, MSB = leftmost column.
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x11, 0x0a, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
};

/** Keep only glyphs we can draw, uppercase, at most two characters. */
export function iconInitials(text: string): string {
  const cleaned = text
    .toUpperCase()
    .split("")
    .filter((c) => c in FONT)
    .join("");
  return cleaned.slice(0, 2) || "C";
}

export interface IconOptions {
  size: number;
  /** Tile color (hex). */
  background: string;
  /** Glyph color (hex). */
  foreground: string;
  /** Up to two characters from A-Z, 0-9, &. */
  text: string;
  /**
   * Maskable icons must fill the whole canvas (the OS applies its own mask)
   * with the glyph inside the 80% safe zone; "any" icons get a rounded tile
   * on a transparent background.
   */
  maskable: boolean;
}

/* ------------------------------ PNG encoding ------------------------------ */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set([type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)], 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encode an RGBA buffer as a PNG file. */
export function encodePng(
  width: number,
  height: number,
  rgba: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter type: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = new Uint8Array(deflateSync(raw));
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/* ------------------------------- rendering -------------------------------- */

/** Coverage (0..1) of a rounded square at pixel (x, y), 3x3 supersampled. */
function roundedCoverage(x: number, y: number, size: number, radius: number): number {
  let hit = 0;
  for (let sy = 0; sy < 3; sy++) {
    for (let sx = 0; sx < 3; sx++) {
      const px = x + (sx + 0.5) / 3;
      const py = y + (sy + 0.5) / 3;
      const cx = Math.min(Math.max(px, radius), size - radius);
      const cy = Math.min(Math.max(py, radius), size - radius);
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy <= radius * radius) hit++;
    }
  }
  return hit / 9;
}

/**
 * Draw the branded tile — rounded square plus initials — into an RGBA buffer at
 * (ox, oy).
 *
 * Extracted so the iOS splash screens can draw the SAME mark as the icon
 * instead of keeping a second copy of the font and the geometry, which is how
 * an app icon and its launch screen end up not quite matching.
 */
export function drawTile(
  rgba: Uint8Array,
  canvasWidth: number,
  canvasHeight: number,
  opts: {
    ox: number;
    oy: number;
    size: number;
    background: string;
    foreground: string;
    text: string;
    maskable?: boolean;
  },
): void {
  const { ox, oy, size } = opts;
  const bg = hexToRgb(opts.background) ?? [30, 58, 95];
  const fg = hexToRgb(opts.foreground) ?? [248, 250, 252];
  const radius = opts.maskable ? 0 : Math.round(size * 0.22);

  const put = (x: number, y: number, c: number[], alpha: number) => {
    if (x < 0 || y < 0 || x >= canvasWidth || y >= canvasHeight) return;
    const i = (y * canvasWidth + x) * 4;
    rgba[i] = c[0];
    rgba[i + 1] = c[1];
    rgba[i + 2] = c[2];
    rgba[i + 3] = alpha;
  };

  // Tile.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cov = opts.maskable ? 1 : roundedCoverage(x, y, size, radius);
      put(ox + x, oy + y, bg, Math.round(cov * 255));
    }
  }

  // Glyphs: block font scaled to fit the safe zone, centered.
  const text = iconInitials(opts.text);
  const cols = text.length * 5 + (text.length - 1); // 1 column gap between glyphs
  const safe = size * (opts.maskable ? 0.5 : 0.6);
  const cell = Math.max(1, Math.floor(safe / Math.max(cols, 7)));
  const glyphW = cols * cell;
  const glyphH = 7 * cell;
  const x0 = Math.round((size - glyphW) / 2);
  const y0 = Math.round((size - glyphH) / 2);
  text.split("").forEach((ch, gi) => {
    const rows = FONT[ch];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (!((rows[r] >> (4 - c)) & 1)) continue;
        const px0 = x0 + (gi * 6 + c) * cell;
        const py0 = y0 + r * cell;
        for (let y = py0; y < py0 + cell; y++) {
          for (let x = px0; x < px0 + cell; x++) {
            if (x < 0 || y < 0 || x >= size || y >= size) continue;
            put(ox + x, oy + y, fg, 255);
          }
        }
      }
    }
  });
}

export function renderIconPng(opts: IconOptions): Uint8Array<ArrayBuffer> {
  const { size } = opts;
  const rgba = new Uint8Array(size * size * 4);
  drawTile(rgba, size, size, {
    ox: 0,
    oy: 0,
    size,
    background: opts.background,
    foreground: opts.foreground,
    text: opts.text,
    maskable: opts.maskable,
  });
  return encodePng(size, size, rgba);
}

/**
 * An iOS launch image at one exact device size.
 *
 * iOS wants a separate PNG for every screen it has ever shipped, which is why
 * most projects check a folder of twenty static files into the repo. That is
 * exactly the wrong shape for a platform that is handed over and rebranded: the
 * files go stale the moment a church changes its colour, and nobody regenerates
 * them. So they are drawn on request from the same brand colour and the same
 * mark the app icon uses, and there is no matrix to maintain.
 */
export function renderSplashPng(opts: {
  width: number;
  height: number;
  /** The screen behind the mark — the manifest's background colour. */
  background: string;
  /** The mark's own tile colour — the theme colour. */
  tile: string;
  foreground: string;
  text: string;
}): Uint8Array<ArrayBuffer> {
  const { width, height } = opts;
  const bg = hexToRgb(opts.background) ?? [255, 255, 255];
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  // A quarter of the short edge, rounded to an even number of pixels so the
  // mark lands on whole pixels and does not shimmer.
  const size = Math.max(48, Math.round(Math.min(width, height) * 0.25 * 0.5) * 2);
  drawTile(rgba, width, height, {
    ox: Math.round((width - size) / 2),
    oy: Math.round((height - size) / 2),
    size,
    background: opts.tile,
    foreground: opts.foreground,
    text: opts.text,
  });
  return encodePng(width, height, rgba);
}
