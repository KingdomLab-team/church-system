import { SITE_URL } from "@/lib/seo";
import type { PublicCalKind } from "@/utils/public-calendar";

/** Build absolute URL for a path. Safe on server (uses SITE_URL) and client. */
export function absoluteUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${p}`;
  }
  return `${SITE_URL}${p}`;
}

export function buildEventShareUrl(eventId: string): string {
  return absoluteUrl(`/events/${eventId}`);
}

export function buildRetreatShareUrl(retreatId: string): string {
  return absoluteUrl(`/retreats/${retreatId}`);
}

export function buildProgramAnchorUrl(
  kind: "ministry" | "mission" | "sunday_school",
  programId: string,
): string {
  const base =
    kind === "ministry" ? "/ministries" : kind === "mission" ? "/missions" : "/sunday-school";
  return absoluteUrl(`${base}#program-${programId}`);
}

/** PublicCalItem.id is `${entityId}-${occurrenceDate-or-iso}`. Recover the entity id. */
export function entityIdFromPublicCalId(id: string): string {
  // Strip the trailing `-YYYY-MM-DD` or `-<iso>` suffix.
  // entity ids are uuids (36 chars with dashes); split on first 36 chars when uuid-shaped.
  const uuidMatch = id.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (uuidMatch) return uuidMatch[1];
  // Fallback: drop last segment after the final `-YYYY-MM-DD` style date or ISO.
  const isoIdx = id.search(/-\d{4}-\d{2}-\d{2}/);
  return isoIdx > 0 ? id.slice(0, isoIdx) : id;
}

/** Resolve the share URL for a homepage Upcoming Events item. */
export function shareUrlForCalItem(kind: PublicCalKind, entityId: string): string {
  switch (kind) {
    case "service":
    case "event":
      return buildEventShareUrl(entityId);
    case "retreat":
      return buildRetreatShareUrl(entityId);
    case "ministry":
      return buildProgramAnchorUrl("ministry", entityId);
    case "mission":
      return buildProgramAnchorUrl("mission", entityId);
    case "sunday_school":
      return buildProgramAnchorUrl("sunday_school", entityId);
    case "volunteer":
      return absoluteUrl(`/serve#opportunity-${entityId}`);
  }
}
