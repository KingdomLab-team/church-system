// Admin → Settings → Training & Resources.
//
// A church-editable panel of help links. It is deliberately EMPTY in the
// template: whoever sets a church up fills it in with whatever training,
// provider or documentation that church should see. The only links the
// template itself carries are the project's own (docs, issues, community) in
// `src/config/community.ts`, shown in a separate card the church can hide.
//
// Stored in `app_settings` through the normal two-layer settings pattern:
// `resources.title`, `resources.description`, `resources.links`.

export const RESOURCES_KEYS = {
  title: "resources.title",
  description: "resources.description",
  links: "resources.links",
} as const;

export const ALL_RESOURCES_KEYS = Object.values(RESOURCES_KEYS);

export const DEFAULT_RESOURCES_TITLE = "Training & Resources";

export interface ResourceLink {
  label: string;
  url: string;
  description: string;
}

export interface ResolvedResources {
  title: string;
  description: string;
  links: ResourceLink[];
}

export const MAX_RESOURCE_LINKS = 8;

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Parse the stored links. Anything malformed is dropped rather than thrown:
 * a bad row in settings must never blank the admin dashboard, and a link that
 * is not http(s) must never render (an admin pasting `javascript:` should get
 * nothing, not a trap for the next person).
 */
export function parseResourceLinks(raw: string | null | undefined): ResourceLink[] {
  if (!raw || !raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ResourceLink[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const url = typeof row.url === "string" ? row.url.trim() : "";
    const label = typeof row.label === "string" ? row.label.trim() : "";
    const description = typeof row.description === "string" ? row.description.trim() : "";
    if (!isHttpUrl(url)) continue;
    out.push({ label: label || url, url, description });
    if (out.length >= MAX_RESOURCE_LINKS) break;
  }
  return out;
}

export function serializeResourceLinks(links: ResourceLink[]): string {
  const clean = links
    .map((l) => ({
      label: l.label.trim(),
      url: l.url.trim(),
      description: l.description.trim(),
    }))
    .filter((l) => isHttpUrl(l.url))
    .slice(0, MAX_RESOURCE_LINKS);
  return clean.length ? JSON.stringify(clean) : "";
}

type Raw = Record<string, string | null | undefined>;

export function resolveResources(raw: Raw = {}): ResolvedResources {
  const title = (raw[RESOURCES_KEYS.title] ?? "").trim();
  return {
    title: title || DEFAULT_RESOURCES_TITLE,
    description: (raw[RESOURCES_KEYS.description] ?? "").trim(),
    links: parseResourceLinks(raw[RESOURCES_KEYS.links]),
  };
}

/** Nothing to show means the panel stays out of the way entirely. */
export function hasResources(r: ResolvedResources): boolean {
  return r.links.length > 0 || r.description.length > 0;
}
