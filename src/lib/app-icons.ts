// Client-side app-icon processing (browser canvas; no image dependency).
//
// The admin uploads one square PNG/JPG (512px minimum) and we derive the four
// sizes the platforms want: 192 and 512 for the manifest, a 512 "maskable"
// variant with the required safe-zone padding (the OS crops maskable icons to
// a circle/squircle, so the artwork sits inside the middle 80%), and 180 for
// `apple-touch-icon`. Runs in the browser where the file already is.

export const ICON_MIN_SIZE = 512;
export const ICON_MAX_BYTES = 8 * 1024 * 1024;

/** Fraction of the canvas the artwork occupies on a maskable icon. */
export const MASKABLE_SAFE_ZONE = 0.8;

export interface IconVariants {
  icon192: Blob;
  icon512: Blob;
  maskable512: Blob;
  apple180: Blob;
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be read as an image."));
    };
    img.src = url;
  });
}

/** Returns a human-readable problem, or null when the file is usable. */
export function validateIconFile(file: File): string | null {
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) return "Please choose a PNG or JPG image.";
  if (file.size > ICON_MAX_BYTES) return "The image must be under 8 MB.";
  return null;
}

export function validateIconImage(img: {
  naturalWidth: number;
  naturalHeight: number;
}): string | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < ICON_MIN_SIZE || h < ICON_MIN_SIZE) {
    return `The image is ${w}×${h}. It needs to be at least ${ICON_MIN_SIZE}×${ICON_MIN_SIZE}.`;
  }
  const ratio = w / h;
  if (ratio < 0.95 || ratio > 1.05) {
    return `The image is ${w}×${h}. App icons must be square.`;
  }
  return null;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not encode the icon."))),
      "image/png",
    ),
  );
}

function renderSquare(
  img: HTMLImageElement,
  size: number,
  opts: { maskable: boolean; padColor: string },
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Center-crop to a square (the validator allows a few percent of slack).
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  if (opts.maskable) {
    ctx.fillStyle = opts.padColor;
    ctx.fillRect(0, 0, size, size);
    const inner = Math.round(size * MASKABLE_SAFE_ZONE);
    const off = Math.round((size - inner) / 2);
    ctx.drawImage(img, sx, sy, side, side, off, off, inner, inner);
  } else {
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  }
  return canvas;
}

/** Build all four PNG variants from a validated source image. */
export async function buildIconVariants(
  img: HTMLImageElement,
  opts: { padColor: string },
): Promise<IconVariants> {
  const [icon192, icon512, maskable512, apple180] = await Promise.all([
    toBlob(renderSquare(img, 192, { maskable: false, padColor: opts.padColor })),
    toBlob(renderSquare(img, 512, { maskable: false, padColor: opts.padColor })),
    toBlob(renderSquare(img, 512, { maskable: true, padColor: opts.padColor })),
    toBlob(renderSquare(img, 180, { maskable: false, padColor: opts.padColor })),
  ]);
  return { icon192, icon512, maskable512, apple180 };
}
