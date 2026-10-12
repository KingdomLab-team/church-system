// iOS launch images ("splash screens"), without a folder of static PNGs.
//
// iOS will not take a single scalable launch image: it wants one PNG per screen
// size, selected by a media query, and it silently shows a white flash for any
// size you did not provide. The usual answer is to check twenty files into the
// repo.
//
// That is the wrong shape for a platform that is sold and rebranded. Those
// files go stale the moment a church changes its colour, and nobody ever
// regenerates them — so this describes the devices instead, and the images are
// drawn on request from the church's own settings. Adding a new iPhone is one
// line here, not twenty new binaries.

export interface SplashDevice {
  /** Logical CSS width and height in points. */
  width: number;
  height: number;
  /** Device pixel ratio. The PNG is width*ratio by height*ratio. */
  ratio: number;
  /** A human label, so the list stays readable when a device is added. */
  label: string;
}

/**
 * The screens worth covering, newest first.
 *
 * Deliberately not exhaustive back to 2014: every entry costs a `<link>` tag in
 * the head of every app page. These cover the iPhones and iPads a church member
 * is realistically holding, and anything not listed simply gets the manifest's
 * background colour, which is the same colour the image would have been.
 */
export const SPLASH_DEVICES: SplashDevice[] = [
  { width: 440, height: 956, ratio: 3, label: "iPhone 16 Pro Max" },
  { width: 402, height: 874, ratio: 3, label: "iPhone 16 Pro" },
  { width: 430, height: 932, ratio: 3, label: "iPhone 15 Pro Max / 14 Pro Max" },
  { width: 393, height: 852, ratio: 3, label: "iPhone 15 / 14 Pro" },
  { width: 428, height: 926, ratio: 3, label: "iPhone 13 Pro Max / 12 Pro Max" },
  { width: 390, height: 844, ratio: 3, label: "iPhone 13 / 12" },
  { width: 375, height: 812, ratio: 3, label: "iPhone 13 mini / X / XS / 11 Pro" },
  { width: 414, height: 896, ratio: 2, label: "iPhone 11 / XR" },
  { width: 414, height: 896, ratio: 3, label: "iPhone 11 Pro Max / XS Max" },
  { width: 375, height: 667, ratio: 2, label: "iPhone SE / 8 / 7" },
  { width: 414, height: 736, ratio: 3, label: "iPhone 8 Plus" },
  { width: 1032, height: 1376, ratio: 2, label: 'iPad Pro 13"' },
  { width: 1024, height: 1366, ratio: 2, label: 'iPad Pro 12.9"' },
  { width: 834, height: 1210, ratio: 2, label: 'iPad Pro 11"' },
  { width: 820, height: 1180, ratio: 2, label: "iPad Air" },
  { width: 768, height: 1024, ratio: 2, label: "iPad / iPad mini" },
];

export type Orientation = "portrait" | "landscape";

export interface SplashLink {
  href: string;
  media: string;
  rel: "apple-touch-startup-image";
}

/** The PNG's pixel size for a device in a given orientation. */
export function pixelSize(
  d: SplashDevice,
  orientation: Orientation,
): { width: number; height: number } {
  const w = Math.round(d.width * d.ratio);
  const h = Math.round(d.height * d.ratio);
  return orientation === "portrait" ? { width: w, height: h } : { width: h, height: w };
}

/** The path this image is served at, e.g. /app-splash/1290x2796. */
export function splashPath(d: SplashDevice, orientation: Orientation): string {
  const { width, height } = pixelSize(d, orientation);
  return `/app-splash/${width}x${height}`;
}

/**
 * The media query iOS matches against. It compares CSS points, not pixels, so
 * the ratio is its own term — getting that wrong is why launch images so often
 * look right on one phone and flash white on the next.
 */
export function splashMedia(d: SplashDevice, orientation: Orientation): string {
  return [
    `(device-width: ${d.width}px)`,
    `(device-height: ${d.height}px)`,
    `(-webkit-device-pixel-ratio: ${d.ratio})`,
    `(orientation: ${orientation})`,
  ].join(" and ");
}

/** Every `<link rel="apple-touch-startup-image">` the app should carry. */
export function splashLinks(devices: SplashDevice[] = SPLASH_DEVICES): SplashLink[] {
  const out: SplashLink[] = [];
  for (const d of devices) {
    for (const orientation of ["portrait", "landscape"] as const) {
      out.push({
        rel: "apple-touch-startup-image",
        href: splashPath(d, orientation),
        media: splashMedia(d, orientation),
      });
    }
  }
  return out;
}

const SPEC = /^(\d{2,5})x(\d{2,5})$/;

/**
 * Read a `WIDTHxHEIGHT` path segment, refusing anything this app would not
 * itself have asked for.
 *
 * The endpoint allocates a buffer of width*height*4 bytes, so an unbounded size
 * from a URL is a way to exhaust the server's memory from the open internet.
 * Only sizes on the list above are served.
 */
export function parseSplashSpec(
  spec: string,
  devices: SplashDevice[] = SPLASH_DEVICES,
): { width: number; height: number } | null {
  const m = SPEC.exec(spec);
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2]);
  const known = devices.some((d) =>
    (["portrait", "landscape"] as const).some((o) => {
      const p = pixelSize(d, o);
      return p.width === width && p.height === height;
    }),
  );
  return known ? { width, height } : null;
}
