// Form builder: pure logic shared by the admin builder, the public page, the
// app screen and the submit server function.

import {
  coerceCustomFieldValue,
  type CustomFieldType,
  type CustomFieldValue,
} from "./custom-fields";

export type FormStatus = "draft" | "open" | "closed";

export interface FormRecord {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: FormStatus;
  opens_at: string | null;
  closes_at: string | null;
  submission_limit: number | null;
  login_required: boolean;
  confirmation_message: string | null;
  show_in_app: boolean;
}

export interface FormField {
  id: string;
  form_id: string;
  key: string;
  label: string;
  type: CustomFieldType;
  options: string[];
  help_text: string | null;
  placeholder: string | null;
  required: boolean;
  sort_order: number;
  map_to: string | null;
}

/** Contact columns a form answer can be mapped onto. */
export const CONTACT_MAP_TARGETS = [
  { value: "contact.first_name", label: "Contact: first name" },
  { value: "contact.last_name", label: "Contact: last name" },
  { value: "contact.email", label: "Contact: email" },
  { value: "contact.phone", label: "Contact: phone" },
  { value: "contact.address", label: "Contact: address" },
] as const;

export type FormAvailability =
  | { state: "open" }
  | { state: "draft" }
  | { state: "not_yet_open"; opensAt: string }
  | { state: "closed" }
  | { state: "full" };

/**
 * Whether a form accepts submissions right now. Draft beats everything, then
 * an explicit "closed" status, then the open/close window, then the limit.
 */
export function formAvailability(
  form: Pick<FormRecord, "status" | "opens_at" | "closes_at" | "submission_limit">,
  submissionCount: number,
  now: Date = new Date(),
): FormAvailability {
  if (form.status === "draft") return { state: "draft" };
  if (form.status === "closed") return { state: "closed" };
  if (form.opens_at && new Date(form.opens_at).getTime() > now.getTime()) {
    return { state: "not_yet_open", opensAt: form.opens_at };
  }
  if (form.closes_at && new Date(form.closes_at).getTime() <= now.getTime()) {
    return { state: "closed" };
  }
  if (form.submission_limit !== null && submissionCount >= form.submission_limit) {
    return { state: "full" };
  }
  return { state: "open" };
}

export function availabilityMessage(a: FormAvailability): string | null {
  switch (a.state) {
    case "open":
      return null;
    case "draft":
      return "This form is not published yet.";
    case "not_yet_open":
      return `This form opens on ${new Date(a.opensAt).toLocaleString()}.`;
    case "closed":
      return "This form is closed.";
    case "full":
      return "This form has reached its submission limit.";
  }
}

export type SubmissionValues = Record<string, CustomFieldValue>;

export type ValidationResult =
  | { ok: true; values: SubmissionValues }
  | { ok: false; errors: Record<string, string> };

/**
 * Validate a raw payload against the form's fields. Unknown keys are dropped,
 * empty optional answers are omitted, and every problem is reported at once
 * (keyed by field key) so the UI can show them inline.
 */
export function validateSubmission(
  fields: FormField[],
  raw: Record<string, unknown>,
): ValidationResult {
  const values: SubmissionValues = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const res = coerceCustomFieldValue(f, raw[f.key]);
    if (!res.ok) {
      errors[f.key] = res.error;
      continue;
    }
    if (res.value !== null) values[f.key] = res.value;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

/** Anonymous rate limit: submissions from one client per form and overall. */
export const ANON_LIMITS = {
  perFormPerWindow: 5,
  overallPerWindow: 20,
  windowMinutes: 15,
} as const;

export function anonRateLimitExceeded(recent: { sameForm: number; anyForm: number }): boolean {
  return (
    recent.sameForm >= ANON_LIMITS.perFormPerWindow ||
    recent.anyForm >= ANON_LIMITS.overallPerWindow
  );
}

/** Contact patch derived from mapped answers ("contact.*" targets only). */
export function contactPatchFromSubmission(
  fields: FormField[],
  values: SubmissionValues,
): Partial<Record<"first_name" | "last_name" | "email" | "phone" | "address", string>> {
  const patch: Record<string, string> = {};
  for (const f of fields) {
    if (!f.map_to || !f.map_to.startsWith("contact.")) continue;
    const v = values[f.key];
    if (v === undefined || v === null || v === "") continue;
    patch[f.map_to.slice("contact.".length)] = Array.isArray(v) ? v.join(", ") : String(v);
  }
  return patch;
}

/** Custom-field values derived from mapped answers ("custom:<id>" targets). */
export function customFieldValuesFromSubmission(
  fields: FormField[],
  values: SubmissionValues,
): { definition_id: string; value: CustomFieldValue }[] {
  const out: { definition_id: string; value: CustomFieldValue }[] = [];
  for (const f of fields) {
    if (!f.map_to || !f.map_to.startsWith("custom:")) continue;
    const v = values[f.key];
    if (v === undefined || v === null || v === "") continue;
    out.push({ definition_id: f.map_to.slice("custom:".length), value: v });
  }
  return out;
}

export function slugifyForm(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "form"
  );
}

/** Unique snake_case key for a new field within a form. */
export function uniqueFieldKey(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base.slice(0, 60)}_${n}`;
  return key;
}

export const FORM_STATUS_LABELS: Record<FormStatus, string> = {
  draft: "Draft",
  open: "Open",
  closed: "Closed",
};
