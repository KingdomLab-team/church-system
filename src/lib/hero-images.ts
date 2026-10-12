// Shared types and helpers for the homepage hero rotation.

export type HeroPeriod = "second" | "minute" | "hour" | "day";

export type HeroImage = { url: string; enabled: boolean };

export const DEFAULT_HERO_SENTINEL = "default";

export const HERO_KEYS = {
  images: "site.hero_images",
  count: "site.hero_rotation_count",
  period: "site.hero_rotation_period",
  legacy: "site.hero_image_url",
} as const;

export const PERIOD_MS: Record<HeroPeriod, number> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
};

export function intervalMs(count: number, period: HeroPeriod): number {
  const c = Math.max(1, Math.floor(count || 1));
  return Math.floor(PERIOD_MS[period] / c);
}

export function parseImages(raw: unknown): HeroImage[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is HeroImage =>
          x && typeof x === "object" && typeof (x as HeroImage).url === "string",
      )
      .map((x) => ({ url: x.url, enabled: x.enabled !== false }));
  } catch {
    return [];
  }
}

export function isValidPeriod(v: unknown): v is HeroPeriod {
  return v === "second" || v === "minute" || v === "hour" || v === "day";
}
