// Planning Center importer: pure logic. CSV parsing, export-type detection,
// column mapping with sensible defaults, value normalisation, and the
// idempotent upsert key. Shared by the admin wizard, the server functions
// and the tests.

export type ImportKind =
  | "people"
  | "households"
  | "groups"
  | "group_members"
  | "giving"
  | "checkins";

export const IMPORT_KIND_LABELS: Record<ImportKind, string> = {
  people: "People",
  households: "Households",
  groups: "Groups",
  group_members: "Group memberships",
  giving: "Giving (donations)",
  checkins: "Check-ins",
};

export const SOURCE_SYSTEM = "pco";

/** Minimal CSV parser: quotes, escaped quotes, CRLF. (Moved from the contacts import dialog.) */
export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cur.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      cur.push(field);
      field = "";
      if (cur.some((c) => c.length > 0)) lines.push(cur);
      cur = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || cur.length > 0) {
    cur.push(field);
    if (cur.some((c) => c.length > 0)) lines.push(cur);
  }
  if (!lines.length) return { headers: [], rows: [] };
  const headers = lines[0].map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (line[idx] ?? "").trim();
    });
    return obj;
  });
  return { headers, rows };
}

// ---------------------------------------------------------------------------
// Field specs: what each import kind can receive, with header synonyms for
// auto-mapping. Synonyms are matched after lower-casing and stripping
// spaces, underscores and punctuation.
// ---------------------------------------------------------------------------
export interface FieldSpec {
  key: string;
  label: string;
  required?: boolean;
  synonyms: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export const IMPORT_FIELDS: Record<ImportKind, FieldSpec[]> = {
  people: [
    {
      key: "source_id",
      label: "Person ID",
      required: true,
      synonyms: ["personid", "id", "pcoid", "planningcenterid"],
    },
    {
      key: "first_name",
      label: "First name",
      required: true,
      synonyms: ["firstname", "first", "givenname", "nickname"],
    },
    {
      key: "last_name",
      label: "Last name",
      synonyms: ["lastname", "last", "surname", "familyname"],
    },
    {
      key: "email",
      label: "Email",
      synonyms: ["email", "emailaddress", "primaryemail", "homeemail", "workemail"],
    },
    {
      key: "phone",
      label: "Phone",
      synonyms: [
        "phone",
        "mobilephone",
        "mobilephonenumber",
        "phonenumber",
        "cellphone",
        "homephone",
        "mobile",
      ],
    },
    {
      key: "address_line1",
      label: "Street address",
      synonyms: [
        "address",
        "street",
        "addressstreet",
        "homeaddress",
        "address1",
        "streetaddress",
        "addressline1",
      ],
    },
    {
      key: "address_line2",
      label: "Address line 2",
      synonyms: ["address2", "addressline2", "street2", "apt"],
    },
    { key: "city", label: "City", synonyms: ["city", "addresscity", "homecity"] },
    { key: "state", label: "State", synonyms: ["state", "addressstate", "homestate", "province"] },
    {
      key: "postal_code",
      label: "ZIP",
      synonyms: ["zip", "zipcode", "postalcode", "addresszip", "homezip"],
    },
    {
      key: "birthdate",
      label: "Birthdate",
      synonyms: ["birthdate", "birthday", "dob", "dateofbirth"],
    },
    { key: "gender", label: "Gender", synonyms: ["gender", "sex"] },
    {
      key: "membership",
      label: "Membership",
      synonyms: ["membership", "membershipstatus", "memberstatus", "status"],
    },
    { key: "child", label: "Child?", synonyms: ["child", "ischild", "kid", "minor"] },
    {
      key: "household_id",
      label: "Household ID",
      synonyms: ["householdid", "household", "familyid", "family"],
    },
    { key: "household_name", label: "Household name", synonyms: ["householdname", "familyname"] },
    {
      key: "household_primary",
      label: "Household primary?",
      synonyms: [
        "householdprimary",
        "householdprimarycontact",
        "primarycontact",
        "isprimary",
        "primary",
      ],
    },
    { key: "notes", label: "Notes", synonyms: ["notes", "note", "comments"] },
    {
      key: "created_at",
      label: "Created at",
      synonyms: ["createdat", "created", "datecreated", "joined"],
    },
  ],
  households: [
    {
      key: "source_id",
      label: "Household ID",
      required: true,
      synonyms: ["householdid", "id", "household"],
    },
    { key: "name", label: "Household name", synonyms: ["householdname", "name", "familyname"] },
    {
      key: "person_source_id",
      label: "Member Person ID",
      synonyms: ["personid", "memberid", "memberpersonid", "person"],
    },
    {
      key: "is_primary",
      label: "Primary contact?",
      synonyms: ["primary", "isprimary", "primarycontact", "householdprimary"],
    },
    {
      key: "address_line1",
      label: "Street address",
      synonyms: ["address", "street", "addressstreet", "address1", "streetaddress"],
    },
    {
      key: "address_line2",
      label: "Address line 2",
      synonyms: ["address2", "addressline2", "street2"],
    },
    { key: "city", label: "City", synonyms: ["city"] },
    { key: "state", label: "State", synonyms: ["state", "province"] },
    { key: "postal_code", label: "ZIP", synonyms: ["zip", "zipcode", "postalcode"] },
  ],
  groups: [
    { key: "source_id", label: "Group ID", required: true, synonyms: ["groupid", "id"] },
    { key: "name", label: "Group name", required: true, synonyms: ["name", "groupname", "group"] },
    { key: "group_type", label: "Group type", synonyms: ["grouptype", "type", "category"] },
    { key: "description", label: "Description", synonyms: ["description", "about", "summary"] },
    {
      key: "schedule",
      label: "Schedule",
      synonyms: ["schedule", "meetingschedule", "meets", "meetingtime", "when"],
    },
    {
      key: "location",
      label: "Location",
      synonyms: ["location", "where", "locationname", "address"],
    },
    { key: "public", label: "Public?", synonyms: ["public", "ispublic", "visibility", "listed"] },
  ],
  group_members: [
    { key: "group_source_id", label: "Group ID", required: true, synonyms: ["groupid", "group"] },
    {
      key: "person_source_id",
      label: "Person ID",
      required: true,
      synonyms: ["personid", "person", "memberid"],
    },
    { key: "role", label: "Role", synonyms: ["role", "membershiprole", "position"] },
    {
      key: "joined_at",
      label: "Joined at",
      synonyms: ["joinedat", "joined", "createdat", "since"],
    },
  ],
  giving: [
    {
      key: "source_id",
      label: "Donation ID",
      required: true,
      synonyms: ["donationid", "id", "transactionid", "giftid"],
    },
    { key: "person_source_id", label: "Person ID", synonyms: ["personid", "donorid", "person"] },
    {
      key: "donor_name",
      label: "Donor name",
      synonyms: ["donor", "donorname", "name", "personname", "person"],
    },
    { key: "donor_email", label: "Donor email", synonyms: ["email", "donoremail"] },
    {
      key: "amount",
      label: "Amount",
      required: true,
      synonyms: ["amount", "total", "amountcents", "gift"],
    },
    {
      key: "fund",
      label: "Fund",
      required: true,
      synonyms: ["fund", "fundname", "designation", "label"],
    },
    {
      key: "received_at",
      label: "Date",
      required: true,
      synonyms: ["receivedat", "date", "receiveddate", "createdat", "completedat", "donationdate"],
    },
    {
      key: "payment_method",
      label: "Method",
      synonyms: ["paymentmethod", "method", "type", "paymenttype", "source"],
    },
    {
      key: "check_number",
      label: "Check number",
      synonyms: ["checknumber", "check", "checkno", "paymentcheckno"],
    },
    { key: "batch", label: "Batch", synonyms: ["batch", "batchname", "batchid"] },
  ],
  checkins: [
    { key: "source_id", label: "Check-in ID", required: true, synonyms: ["checkinid", "id"] },
    {
      key: "person_source_id",
      label: "Person ID",
      required: true,
      synonyms: ["personid", "person"],
    },
    {
      key: "checked_in_at",
      label: "Checked in at",
      required: true,
      synonyms: ["checkedinat", "createdat", "date", "checkintime", "time"],
    },
    { key: "event", label: "Event", synonyms: ["event", "eventname", "service"] },
    { key: "location", label: "Location / room", synonyms: ["location", "room", "locationname"] },
    { key: "security_code", label: "Security code", synonyms: ["securitycode", "code"] },
  ],
};

export type ColumnTarget =
  | { kind: "field"; key: string }
  | { kind: "custom_field"; definition_id: string }
  | { kind: "skip" };

/** Guess the export type from the headers. Returns null when nothing matches. */
export function detectImportKind(headers: string[]): ImportKind | null {
  const h = new Set(headers.map(norm));
  const has = (...names: string[]) => names.some((n) => h.has(norm(n)));
  if (has("Donation ID") || (has("Amount") && has("Fund"))) return "giving";
  if (has("Check-in ID") || has("Checked In At") || (has("Security Code") && has("Person ID")))
    return "checkins";
  if (has("Group ID") && has("Person ID")) return "group_members";
  if (has("Group ID") || (has("Group Name") && has("Group Type"))) return "groups";
  if (has("Household ID") && !has("First Name") && !has("Person ID") && has("Household Name"))
    return "households";
  if (has("Household ID") && has("Person ID") && !has("First Name")) return "households";
  if (has("First Name") || has("Person ID")) return "people";
  return null;
}

/** Default column → target mapping for a kind. Each field is used at most once. */
export function autoMapColumns(
  kind: ImportKind,
  headers: string[],
  customFields: { id: string; label: string; key: string }[] = [],
): Record<string, ColumnTarget> {
  const mapping: Record<string, ColumnTarget> = {};
  const used = new Set<string>();
  const specs = IMPORT_FIELDS[kind];
  // Pass 1: exact synonym matches, in spec order so "Person ID" beats "ID".
  for (const spec of specs) {
    for (const h of headers) {
      if (mapping[h]) continue;
      if (spec.synonyms.some((s) => norm(s) === norm(h)) && !used.has(spec.key)) {
        mapping[h] = { kind: "field", key: spec.key };
        used.add(spec.key);
        break;
      }
    }
  }
  // Pass 2: custom fields (people only) by label or key.
  if (kind === "people") {
    for (const h of headers) {
      if (mapping[h]) continue;
      const cf = customFields.find((d) => norm(d.label) === norm(h) || d.key === norm(h));
      if (cf) mapping[h] = { kind: "custom_field", definition_id: cf.id };
    }
  }
  for (const h of headers) if (!mapping[h]) mapping[h] = { kind: "skip" };
  return mapping;
}

/** Required fields that no column is mapped to. */
export function missingRequired(
  kind: ImportKind,
  mapping: Record<string, ColumnTarget>,
): FieldSpec[] {
  const mapped = new Set(
    Object.values(mapping).flatMap((t) => (t.kind === "field" ? [t.key] : [])),
  );
  return IMPORT_FIELDS[kind].filter((f) => f.required && !mapped.has(f.key));
}

/** Pull a row's values into { fieldKey: value } using the mapping; blank = absent. */
export function projectRow(
  row: Record<string, string>,
  mapping: Record<string, ColumnTarget>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [col, target] of Object.entries(mapping)) {
    if (target.kind !== "field") continue;
    const v = (row[col] ?? "").trim();
    if (v) out[target.key] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Normalisers
// ---------------------------------------------------------------------------
const TRUTHY = new Set(["true", "t", "yes", "y", "1", "x", "primary"]);
export function parseBool(v: string | undefined): boolean {
  return v !== undefined && TRUTHY.has(v.trim().toLowerCase());
}

/** "$1,234.56" | "1234.56" | "1234" (cents when the header says cents) → cents. */
export function parseMoneyCents(v: string | undefined, alreadyCents = false): number | null {
  if (!v) return null;
  const cleaned = v.replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return alreadyCents ? Math.round(n) : Math.round(n * 100);
}

/** Dates: ISO, "2024-03-07 10:00:00 UTC", "3/7/2024", "March 7, 2024" → ISO timestamp (UTC noon for date-only). */
export function parseDateTime(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) return `${s}T12:00:00.000Z`;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (us) {
    let y = Number(us[3]);
    if (us[3].length === 2) y += y >= 70 ? 1900 : 2000;
    const d = new Date(Date.UTC(y, Number(us[1]) - 1, Number(us[2]), 12));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const t = new Date(s.replace(/ UTC$/, "Z").replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T"));
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

export function parseDateOnly(v: string | undefined): string | null {
  const iso = parseDateTime(v);
  return iso ? iso.slice(0, 10) : null;
}

export function normalizeMethod(
  v: string | undefined,
): "cash" | "check" | "card" | "ach" | "other" {
  const s = (v ?? "").toLowerCase();
  if (s.includes("cash")) return "cash";
  if (s.includes("check") || s.includes("cheque")) return "check";
  if (s.includes("card") || s.includes("credit") || s.includes("debit") || s.includes("stripe"))
    return "card";
  if (s.includes("ach") || s.includes("bank") || s.includes("eft")) return "ach";
  return "other";
}

export function normalizeGroupRole(v: string | undefined): "leader" | "co_leader" | "member" {
  const s = (v ?? "").toLowerCase();
  if (s.includes("co")) return "co_leader";
  if (s.includes("lead") || s.includes("admin")) return "leader";
  return "member";
}

/** Membership text → contact type. Planning Center uses free-text membership names. */
export function normalizeMembership(v: string | undefined): "member" | "visitor" {
  const s = (v ?? "").toLowerCase();
  return s.includes("member") && !s.includes("non") && !s.includes("former") ? "member" : "visitor";
}

/** Under 18 by birthdate, or an explicit child flag. */
export function isChild(row: { child?: string; birthdate?: string }, now = new Date()): boolean {
  if (row.child !== undefined && row.child !== "") return parseBool(row.child);
  const dob = parseDateOnly(row.birthdate);
  if (!dob) return false;
  const years = (now.getTime() - new Date(`${dob}T00:00:00Z`).getTime()) / (365.25 * 86_400_000);
  return years < 18;
}

/** The idempotent key stored on imported rows. */
export function sourceKey(
  kind: "person" | "household" | "group" | "donation" | "checkin",
  id: string,
): string {
  return `${kind}:${id.trim()}`;
}

// ---------------------------------------------------------------------------
// Dry-run counting
// ---------------------------------------------------------------------------
export interface DryRunSummary {
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; reason: string }[];
}

/**
 * Classify rows against what already exists. `existingIds` are source ids
 * already in the database; rows without a source id are errors (the key is
 * what makes re-runs safe), duplicates within the file update themselves.
 */
export function dryRun(
  rows: { source_id?: string; error?: string }[],
  existingIds: Set<string>,
): DryRunSummary {
  const out: DryRunSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    if (r.error) {
      out.errors.push({ row: i + 2, reason: r.error }); // +2: header row and 1-based
      return;
    }
    if (!r.source_id) {
      out.skipped++;
      return;
    }
    if (existingIds.has(r.source_id) || seen.has(r.source_id)) out.updated++;
    else out.created++;
    seen.add(r.source_id);
  });
  return out;
}

/** Error report as CSV (row number + reason), for download. */
export function errorReportCsv(errors: { row: number; reason: string }[]): string {
  const lines = [
    "Row,Reason",
    ...errors.map((e) => `${e.row || ""},"${e.reason.replace(/"/g, '""')}"`),
  ];
  return lines.join("\n");
}

/** The order the exports should be imported in, with why. */
export const IMPORT_ORDER: { kind: ImportKind; why: string }[] = [
  { kind: "people", why: "Everything else links to people by their Planning Center Person ID." },
  {
    kind: "households",
    why: "Needs people first; builds families and guardian links for check-in.",
  },
  { kind: "groups", why: "Creates the groups." },
  {
    kind: "group_members",
    why: "Needs groups and people. Only people with an app account join a roster.",
  },
  { kind: "giving", why: "Needs people so gifts land on the right giving statements." },
  {
    kind: "checkins",
    why: "Needs people and households (children). History only; no follow-up cards.",
  },
];
