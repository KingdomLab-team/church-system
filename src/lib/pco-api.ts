// Planning Center API importer: pure logic. Turns Planning Center's JSON:API
// pages into the same flat rows the CSV importer takes (keyed by the field
// keys in IMPORT_FIELDS), so the API path reuses every upsert, idempotency
// key and error report the CSV path already has. No network here; the server
// functions in src/utils/pco-api.functions.ts do the fetching.

import { IMPORT_FIELDS, type ColumnTarget, type ImportKind } from "./pco-import";

export const PCO_API_BASE = "https://api.planningcenteronline.com";

/** What the one-click migration pulls, in dependency order. Households come in with People. */
export const API_IMPORT_KINDS = [
  "people",
  "groups",
  "group_members",
  "giving",
  "checkins",
] as const;
export type ApiImportKind = (typeof API_IMPORT_KINDS)[number];

/** The Planning Center product each kind reads from (access is granted per product). */
export const API_KIND_PRODUCT: Record<ApiImportKind, "People" | "Groups" | "Giving" | "Check-Ins"> =
  {
    people: "People",
    groups: "Groups",
    group_members: "Groups",
    giving: "Giving",
    checkins: "Check-Ins",
  };

/** First page of each list. `per_page=100` is Planning Center's maximum. */
export const API_FIRST_PAGE: Record<Exclude<ApiImportKind, "group_members">, string> = {
  people: `${PCO_API_BASE}/people/v2/people?per_page=100&include=emails,phone_numbers,addresses,households`,
  groups: `${PCO_API_BASE}/groups/v2/groups?per_page=100&include=group_type,location`,
  giving: `${PCO_API_BASE}/giving/v2/donations?per_page=100&include=designations&order=received_at`,
  checkins: `${PCO_API_BASE}/check-ins/v2/check_ins?per_page=100&include=event,locations&order=created_at`,
};

export function groupMembershipsUrl(groupId: string): string {
  return `${PCO_API_BASE}/groups/v2/groups/${encodeURIComponent(groupId)}/memberships?per_page=100&include=person`;
}

/**
 * Only ever send the church's Planning Center credentials to Planning Center.
 * Pagination links come back from the API and are echoed through the browser
 * as a cursor, so every URL is checked before it is fetched.
 */
export function isPcoApiUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.host === "api.planningcenteronline.com";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// JSON:API shapes (only what we read)
// ---------------------------------------------------------------------------
export interface JsonApiRef {
  type: string;
  id: string;
}
export interface JsonApiResource {
  type: string;
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: JsonApiRef | JsonApiRef[] | null }>;
}
export interface JsonApiPage {
  data: JsonApiResource[] | JsonApiResource;
  included?: JsonApiResource[];
  links?: { next?: string | null };
  meta?: { total_count?: number; next?: { offset?: number } };
}

type Included = Map<string, JsonApiResource>;

export function indexIncluded(included: JsonApiResource[] | undefined): Included {
  const m: Included = new Map();
  for (const r of included ?? []) m.set(`${r.type}:${r.id}`, r);
  return m;
}

/** The refs a relationship points at, as an array (to-one or to-many). */
export function relRefs(r: JsonApiResource, name: string): JsonApiRef[] {
  const d = r.relationships?.[name]?.data;
  if (!d) return [];
  return Array.isArray(d) ? d : [d];
}

/** Resolve a relationship against `included`. Missing entries are dropped. */
export function relIncluded(r: JsonApiResource, name: string, inc: Included): JsonApiResource[] {
  return relRefs(r, name)
    .map((ref) => inc.get(`${ref.type}:${ref.id}`))
    .filter((x): x is JsonApiResource => Boolean(x));
}

function listOf(page: JsonApiPage): JsonApiResource[] {
  return Array.isArray(page.data) ? page.data : [page.data];
}

/** Attribute as a trimmed string; blank for null, undefined and objects. */
function s(r: JsonApiResource | undefined, key: string): string {
  const v = r?.attributes?.[key];
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

function bool(r: JsonApiResource | undefined, key: string): boolean | undefined {
  const v = r?.attributes?.[key];
  return typeof v === "boolean" ? v : undefined;
}

/** Primary entry of a contact list (emails, phones, addresses), else the first. */
function primaryOf(items: JsonApiResource[]): JsonApiResource | undefined {
  return items.find((i) => bool(i, "primary") === true) ?? items[0];
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Drop blank values so a row looks exactly like a projected CSV row. */
function compact(row: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) if (v) out[k] = v;
  return out;
}

// ---------------------------------------------------------------------------
// Mappers: one Planning Center page → importer rows
// ---------------------------------------------------------------------------
export interface MappedPage {
  rows: Record<string, string>[];
  /** Records deliberately left out, with why (they land in the error report). */
  skipped: string[];
}

export function mapPeoplePage(page: JsonApiPage): MappedPage {
  const inc = indexIncluded(page.included);
  const rows = listOf(page).map((p) => {
    const email = primaryOf(relIncluded(p, "emails", inc));
    const phone = primaryOf(relIncluded(p, "phone_numbers", inc));
    const addr = primaryOf(relIncluded(p, "addresses", inc));
    const household = relIncluded(p, "households", inc)[0];
    const primaryContactId = s(household, "primary_contact_id");
    const child = bool(p, "child");
    return compact({
      source_id: p.id,
      first_name: s(p, "first_name") || s(p, "given_name") || s(p, "nickname"),
      last_name: s(p, "last_name"),
      email: s(email, "address"),
      phone: s(phone, "number"),
      address_line1: s(addr, "street_line_1") || s(addr, "street"),
      address_line2: s(addr, "street_line_2"),
      city: s(addr, "city"),
      state: s(addr, "state"),
      postal_code: s(addr, "zip"),
      birthdate: s(p, "birthdate"),
      gender: s(p, "gender"),
      membership: s(p, "membership"),
      child: child === undefined ? "" : child ? "true" : "false",
      household_id: household?.id ?? "",
      household_name: s(household, "name"),
      household_primary: household ? (primaryContactId === p.id ? "true" : "false") : "",
      created_at: s(p, "created_at"),
    });
  });
  return { rows, skipped: [] };
}

export function mapGroupsPage(page: JsonApiPage): MappedPage {
  const inc = indexIncluded(page.included);
  const rows: Record<string, string>[] = [];
  const skipped: string[] = [];
  for (const g of listOf(page)) {
    if (s(g, "archived_at")) {
      skipped.push(`Group "${s(g, "name")}" (${g.id}) is archived in Planning Center`);
      continue;
    }
    const type = relIncluded(g, "group_type", inc)[0];
    const loc = relIncluded(g, "location", inc)[0];
    // Planning Center only gives a Church Center URL to groups listed there.
    const listed = bool(g, "listed");
    const isPublic = listed ?? Boolean(s(g, "public_church_center_web_url"));
    rows.push(
      compact({
        source_id: g.id,
        name: s(g, "name"),
        group_type: s(type, "name"),
        description: s(g, "description_as_plain_text") || stripHtml(s(g, "description")),
        schedule: s(g, "schedule"),
        location: s(loc, "name") || s(loc, "full_formatted_address"),
        public: isPublic ? "true" : "false",
      }),
    );
  }
  return { rows, skipped };
}

export function mapMembershipsPage(page: JsonApiPage, groupId: string): MappedPage {
  const rows = listOf(page).map((m) =>
    compact({
      group_source_id: groupId,
      person_source_id: relRefs(m, "person")[0]?.id ?? s(m, "person_id"),
      role: s(m, "role"),
      joined_at: s(m, "joined_at"),
    }),
  );
  return { rows, skipped: [] };
}

/**
 * One row per designation: a gift split across two funds becomes two gifts
 * so each fund's statement totals are right. A single-fund gift keeps the
 * plain Donation ID, which matches a CSV import of the same gift.
 */
export function mapDonationsPage(page: JsonApiPage, fundNames: Map<string, string>): MappedPage {
  const inc = indexIncluded(page.included);
  const rows: Record<string, string>[] = [];
  const skipped: string[] = [];
  for (const d of listOf(page)) {
    if (bool(d, "refunded")) {
      skipped.push(`Donation ${d.id} was refunded`);
      continue;
    }
    const status = s(d, "payment_status");
    if (status && status !== "succeeded") {
      skipped.push(`Donation ${d.id} is ${status}, not completed`);
      continue;
    }
    const designations = relIncluded(d, "designations", inc);
    const base = {
      person_source_id: relRefs(d, "person")[0]?.id ?? "",
      received_at: s(d, "received_at") || s(d, "created_at"),
      payment_method: s(d, "payment_method") || s(d, "payment_method_sub"),
      check_number: s(d, "payment_check_number"),
    };
    if (designations.length === 0) {
      skipped.push(`Donation ${d.id} has no fund designation`);
      continue;
    }
    for (const des of designations) {
      const fundId = relRefs(des, "fund")[0]?.id ?? "";
      rows.push(
        compact({
          ...base,
          source_id: designations.length === 1 ? d.id : `${d.id}:${des.id}`,
          amount: s(des, "amount_cents"),
          fund: fundNames.get(fundId) ?? (fundId ? `Fund ${fundId}` : ""),
        }),
      );
    }
  }
  return { rows, skipped };
}

export function mapFundsPage(page: JsonApiPage): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of listOf(page)) m.set(f.id, s(f, "name") || `Fund ${f.id}`);
  return m;
}

export function mapCheckinsPage(page: JsonApiPage): MappedPage {
  const inc = indexIncluded(page.included);
  const rows: Record<string, string>[] = [];
  const skipped: string[] = [];
  for (const c of listOf(page)) {
    const personId = relRefs(c, "person")[0]?.id;
    if (!personId) {
      const who = [s(c, "first_name"), s(c, "last_name")].filter(Boolean).join(" ");
      skipped.push(
        `Check-in ${c.id}${who ? ` (${who})` : ""} is a guest with no Planning Center person`,
      );
      continue;
    }
    const event = relIncluded(c, "event", inc)[0];
    const location = relIncluded(c, "locations", inc)[0];
    rows.push(
      compact({
        source_id: c.id,
        person_source_id: personId,
        checked_in_at: s(c, "created_at"),
        event: s(event, "name"),
        location: s(location, "name"),
        security_code: s(c, "security_code"),
      }),
    );
  }
  return { rows, skipped };
}

/** Group IDs on a groups page (the memberships pass walks every group). */
export function groupIdsOf(page: JsonApiPage): string[] {
  return listOf(page)
    .filter((g) => !s(g, "archived_at"))
    .map((g) => g.id);
}

/** API rows already use the importer's field keys, so the mapping is the identity. */
export function identityMapping(kind: ImportKind): Record<string, ColumnTarget> {
  const m: Record<string, ColumnTarget> = {};
  for (const f of IMPORT_FIELDS[kind]) m[f.key] = { kind: "field", key: f.key };
  return m;
}

/** Friendly message for a Planning Center HTTP status. */
export function pcoErrorMessage(status: number, product: string): string {
  if (status === 401)
    return "Planning Center did not accept the App ID and Secret. Check them and try again.";
  if (status === 403)
    return `The Planning Center account that made this token has no access to ${product}.`;
  if (status === 404) return `${product} is not turned on for this Planning Center account.`;
  if (status === 429) return "Planning Center asked us to slow down. Retrying shortly.";
  return `Planning Center returned an error (${status}).`;
}
