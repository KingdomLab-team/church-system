// Custom fields: pure logic shared by the admin settings UI, the contact and
// household pages, the app's profile screen, and the CSV import/export.
//
// One type vocabulary is used by both custom fields (section 2) and the form
// builder (section 3), so validation lives here and nowhere else.

export const CUSTOM_FIELD_ENTITIES = ["contact", "household"] as const;
export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number];

export const CUSTOM_FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "date",
  "single_select",
  "multi_select",
  "checkbox",
  "phone",
  "email",
  "url",
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  date: "Date",
  single_select: "Single choice",
  multi_select: "Multiple choice",
  checkbox: "Checkbox",
  phone: "Phone",
  email: "Email",
  url: "Link (URL)",
};

export const CUSTOM_FIELD_VISIBILITIES = ["staff", "member_visible", "member_editable"] as const;
export type CustomFieldVisibility = (typeof CUSTOM_FIELD_VISIBILITIES)[number];

export const CUSTOM_FIELD_VISIBILITY_LABELS: Record<
  CustomFieldVisibility,
  { label: string; help: string }
> = {
  staff: {
    label: "Staff only",
    help: "Only admins and leaders can see this. Use for pastoral notes and background checks.",
  },
  member_visible: {
    label: "Visible to the member",
    help: "The person can see this on their own profile in the app but cannot change it.",
  },
  member_editable: {
    label: "Member can edit",
    help: "The person can see and update this on their own profile in the app.",
  },
};

export interface CustomFieldDefinition {
  id: string;
  entity: CustomFieldEntity;
  key: string;
  label: string;
  type: CustomFieldType;
  options: string[];
  help_text: string | null;
  required: boolean;
  sort_order: number;
  visibility: CustomFieldVisibility;
  archived_at: string | null;
}

type DefinitionRow = {
  id: string;
  entity: string;
  key: string;
  label: string;
  type: string;
  options: unknown;
  help_text: string | null;
  required: boolean;
  sort_order: number;
  visibility: string;
  archived_at: string | null;
};

/** Convert a database row (options as JSON) into a typed definition. */
export function toDefinition(row: DefinitionRow): CustomFieldDefinition {
  return {
    id: row.id,
    entity: row.entity as CustomFieldEntity,
    key: row.key,
    label: row.label,
    type: row.type as CustomFieldDefinition["type"],
    options: Array.isArray(row.options) ? row.options.map(String) : [],
    help_text: row.help_text,
    required: row.required,
    sort_order: row.sort_order,
    visibility: row.visibility as CustomFieldDefinition["visibility"],
    archived_at: row.archived_at,
  };
}

/** JSON shapes stored in custom_field_values.value, by type. */
export type CustomFieldValue = string | number | boolean | string[];

export const SELECT_TYPES: ReadonlySet<CustomFieldType> = new Set([
  "single_select",
  "multi_select",
]);

export function needsOptions(type: CustomFieldType): boolean {
  return SELECT_TYPES.has(type);
}

/** Turn a label into a stable snake_case key ("Background check date" → "background_check_date"). */
export function keyFromLabel(label: string): string {
  const k = label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^ -~]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  if (!k) return "field";
  return /^[a-z]/.test(k) ? k : `f_${k}`.slice(0, 64);
}

/** Parse option text (one per line or comma separated) into a clean list. */
export function parseOptions(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const v = raw.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

export type CoerceResult =
  | { ok: true; value: CustomFieldValue | null }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TRUTHY = new Set(["true", "t", "yes", "y", "1", "x", "on", "checked"]);
const FALSY = new Set(["false", "f", "no", "n", "0", "off", "", "unchecked"]);

/**
 * Coerce a raw input (from a form field, a CSV cell, or JSON) into the stored
 * shape for the field's type, validating as it goes. Empty input yields
 * `null` (meaning "clear the value") unless the field is required.
 */
export function coerceCustomFieldValue(
  def: Pick<CustomFieldDefinition, "type" | "options" | "required" | "label">,
  raw: unknown,
): CoerceResult {
  const empty =
    raw === null ||
    raw === undefined ||
    (typeof raw === "string" && raw.trim() === "") ||
    (Array.isArray(raw) && raw.length === 0);
  if (empty) {
    if (def.required && def.type !== "checkbox")
      return { ok: false, error: `${def.label} is required` };
    return { ok: true, value: def.type === "checkbox" ? false : null };
  }
  switch (def.type) {
    case "text":
    case "long_text": {
      const s = String(raw).trim();
      const max = def.type === "text" ? 500 : 10000;
      if (s.length > max) return { ok: false, error: `${def.label} is too long (max ${max})` };
      return { ok: true, value: s };
    }
    case "number": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[,$\s]/g, ""));
      if (!Number.isFinite(n)) return { ok: false, error: `${def.label} must be a number` };
      return { ok: true, value: n };
    }
    case "date": {
      const s = String(raw).trim();
      const iso = toIsoDate(s);
      if (!iso) return { ok: false, error: `${def.label} must be a date (YYYY-MM-DD)` };
      return { ok: true, value: iso };
    }
    case "checkbox": {
      if (typeof raw === "boolean") return { ok: true, value: raw };
      const s = String(raw).trim().toLowerCase();
      if (TRUTHY.has(s)) return { ok: true, value: true };
      if (FALSY.has(s)) return { ok: true, value: false };
      return { ok: false, error: `${def.label} must be yes or no` };
    }
    case "single_select": {
      const s = String(raw).trim();
      const match = def.options.find((o) => o.toLowerCase() === s.toLowerCase());
      if (!match) return { ok: false, error: `${def.label}: "${s}" is not one of the options` };
      return { ok: true, value: match };
    }
    case "multi_select": {
      const parts = Array.isArray(raw)
        ? raw.map(String)
        : String(raw)
            .split(/[;,|\n]/)
            .map((p) => p.trim())
            .filter(Boolean);
      const out: string[] = [];
      for (const p of parts) {
        const match = def.options.find((o) => o.toLowerCase() === p.trim().toLowerCase());
        if (!match) return { ok: false, error: `${def.label}: "${p}" is not one of the options` };
        if (!out.includes(match)) out.push(match);
      }
      if (out.length === 0) {
        if (def.required) return { ok: false, error: `${def.label} is required` };
        return { ok: true, value: null };
      }
      return { ok: true, value: out };
    }
    case "phone": {
      const s = String(raw).trim();
      const digits = s.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15)
        return { ok: false, error: `${def.label} must be a phone number` };
      return { ok: true, value: s };
    }
    case "email": {
      const s = String(raw).trim().toLowerCase();
      if (!EMAIL_RE.test(s)) return { ok: false, error: `${def.label} must be an email address` };
      return { ok: true, value: s };
    }
    case "url": {
      let s = String(raw).trim();
      if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
      try {
        const u = new URL(s);
        if (!u.hostname.includes(".")) throw new Error("no host");
        return { ok: true, value: u.toString() };
      } catch {
        return { ok: false, error: `${def.label} must be a web address` };
      }
    }
  }
}

/** Accepts YYYY-MM-DD, MM/DD/YYYY, M/D/YY and ISO timestamps; returns YYYY-MM-DD. */
export function toIsoDate(input: string): string | null {
  const s = input.trim();
  if (DATE_RE.test(s)) return isValidYmd(s) ? s : null;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})[T ]/);
  if (iso) return isValidYmd(iso[1]) ? iso[1] : null;
  const us = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (us) {
    let year = Number(us[3]);
    if (us[3].length === 2) year += year >= 70 ? 1900 : 2000;
    const ymd = `${year}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
    return isValidYmd(ymd) ? ymd : null;
  }
  return null;
}

function isValidYmd(ymd: string): boolean {
  const [y, m, d] = ymd.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Human-readable rendering of a stored value (for tables, CSV, timelines). */
export function formatCustomFieldValue(
  type: CustomFieldType,
  value: CustomFieldValue | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  switch (type) {
    case "checkbox":
      return value === true ? "Yes" : "No";
    case "multi_select":
      return Array.isArray(value) ? value.join(", ") : String(value);
    case "date": {
      const s = String(value);
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : s;
    }
    default:
      return String(value);
  }
}

/** The raw string an <input> should show for a stored value. */
export function inputStringFor(
  type: CustomFieldType,
  value: CustomFieldValue | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  if (type === "multi_select") return Array.isArray(value) ? value.join(", ") : String(value);
  if (type === "checkbox") return value === true ? "true" : "false";
  return String(value);
}

/** Raw form state for one field: string, string[] (multi select) or boolean (checkbox). */
export type Draft = string | string[] | boolean;

export function draftFromValue(
  def: Pick<CustomFieldDefinition, "type">,
  value: CustomFieldValue | null,
): Draft {
  if (def.type === "checkbox") return value === true;
  if (def.type === "multi_select") return Array.isArray(value) ? value : [];
  return value === null || value === undefined ? "" : String(value);
}

export type Viewer = "anon" | "member" | "staff";
export type FieldAccess = "hidden" | "read" | "edit";

/**
 * What a viewer may do with a field. `own` is whether the record being viewed
 * belongs to the member (a member never sees fields on someone else's record).
 * Archived definitions are hidden from members and read-only for staff.
 */
export function resolveFieldAccess(
  def: Pick<CustomFieldDefinition, "visibility" | "archived_at">,
  viewer: Viewer,
  own = false,
): FieldAccess {
  if (viewer === "staff") return def.archived_at ? "read" : "edit";
  if (viewer === "anon" || !own || def.archived_at) return "hidden";
  if (def.visibility === "member_editable") return "edit";
  if (def.visibility === "member_visible") return "read";
  return "hidden";
}

/** Sort active definitions first by sort_order, archived ones last. */
export function sortDefinitions<
  T extends Pick<CustomFieldDefinition, "sort_order" | "archived_at" | "label">,
>(defs: T[]): T[] {
  return [...defs].sort((a, b) => {
    const aa = a.archived_at ? 1 : 0;
    const ba = b.archived_at ? 1 : 0;
    if (aa !== ba) return aa - ba;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.label.localeCompare(b.label);
  });
}

/**
 * Does a stored value satisfy a list filter? `needle` is the raw filter text.
 * Select/checkbox types match exactly (case-insensitive), everything else
 * matches on "contains". An empty needle means "has any value".
 */
export function valueMatchesFilter(
  type: CustomFieldType,
  value: CustomFieldValue | null | undefined,
  needle: string,
): boolean {
  const n = needle.trim().toLowerCase();
  if (value === null || value === undefined || value === "") return false;
  if (!n) return true;
  switch (type) {
    case "checkbox":
      return (value === true ? "yes" : "no") === (TRUTHY.has(n) ? "yes" : "no");
    case "single_select":
      return String(value).toLowerCase() === n;
    case "multi_select":
      return Array.isArray(value) && value.some((v) => v.toLowerCase() === n);
    default:
      return formatCustomFieldValue(type, value).toLowerCase().includes(n);
  }
}

/** CSV column header used for a custom field on export (and recognised on import). */
export function csvHeaderFor(def: Pick<CustomFieldDefinition, "label">): string {
  return def.label;
}
