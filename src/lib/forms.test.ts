import { describe, expect, it } from "vitest";
import {
  anonRateLimitExceeded,
  contactPatchFromSubmission,
  customFieldValuesFromSubmission,
  formAvailability,
  slugifyForm,
  uniqueFieldKey,
  validateSubmission,
  type FormField,
} from "./forms";

const base = {
  status: "open" as const,
  opens_at: null,
  closes_at: null,
  submission_limit: null,
};
const now = new Date("2026-06-01T12:00:00Z");

function field(p: Partial<FormField>): FormField {
  return {
    id: "f",
    form_id: "form",
    key: "k",
    label: "Field",
    type: "text",
    options: [],
    help_text: null,
    placeholder: null,
    required: false,
    sort_order: 0,
    map_to: null,
    ...p,
  };
}

describe("formAvailability", () => {
  it("drafts and closed forms never accept", () => {
    expect(formAvailability({ ...base, status: "draft" }, 0, now).state).toBe("draft");
    expect(formAvailability({ ...base, status: "closed" }, 0, now).state).toBe("closed");
  });
  it("honours the open/close window", () => {
    expect(formAvailability({ ...base, opens_at: "2026-06-02T00:00:00Z" }, 0, now).state).toBe(
      "not_yet_open",
    );
    expect(formAvailability({ ...base, opens_at: "2026-05-01T00:00:00Z" }, 0, now).state).toBe(
      "open",
    );
    expect(formAvailability({ ...base, closes_at: "2026-06-01T12:00:00Z" }, 0, now).state).toBe(
      "closed",
    );
    expect(formAvailability({ ...base, closes_at: "2026-06-01T12:00:01Z" }, 0, now).state).toBe(
      "open",
    );
  });
  it("enforces the submission limit", () => {
    expect(formAvailability({ ...base, submission_limit: 10 }, 9, now).state).toBe("open");
    expect(formAvailability({ ...base, submission_limit: 10 }, 10, now).state).toBe("full");
  });
  it("draft outranks the window, closed outranks the limit", () => {
    expect(
      formAvailability({ ...base, status: "draft", opens_at: "2026-05-01T00:00:00Z" }, 0, now)
        .state,
    ).toBe("draft");
    expect(formAvailability({ ...base, status: "closed", submission_limit: 1 }, 5, now).state).toBe(
      "closed",
    );
  });
});

describe("validateSubmission", () => {
  const fields = [
    field({ key: "name", label: "Name", required: true }),
    field({ key: "email", label: "Email", type: "email" }),
    field({ key: "size", label: "Size", type: "single_select", options: ["S", "M"] }),
    field({ key: "agree", label: "Agree", type: "checkbox", required: true }),
  ];
  it("coerces and drops empties and unknown keys", () => {
    const r = validateSubmission(fields, { name: " Pat ", email: "", agree: true, junk: "x" });
    expect(r).toEqual({ ok: true, values: { name: "Pat", agree: true } });
  });
  it("reports every error keyed by field", () => {
    const r = validateSubmission(fields, { name: "", email: "nope", size: "XL", agree: "no" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["email", "name", "size"]);
  });
});

describe("anonRateLimitExceeded", () => {
  it("trips on the per-form or overall window", () => {
    expect(anonRateLimitExceeded({ sameForm: 4, anyForm: 4 })).toBe(false);
    expect(anonRateLimitExceeded({ sameForm: 5, anyForm: 5 })).toBe(true);
    expect(anonRateLimitExceeded({ sameForm: 1, anyForm: 20 })).toBe(true);
  });
});

describe("contact mapping", () => {
  const fields = [
    field({ key: "first", map_to: "contact.first_name" }),
    field({ key: "mail", type: "email", map_to: "contact.email" }),
    field({ key: "teams", type: "multi_select", options: ["A", "B"], map_to: "custom:abc" }),
    field({ key: "note" }),
  ];
  it("builds the contact patch from contact.* targets only", () => {
    expect(
      contactPatchFromSubmission(fields, {
        first: "Pat",
        mail: "p@x.org",
        note: "hi",
        teams: ["A"],
      }),
    ).toEqual({ first_name: "Pat", email: "p@x.org" });
  });
  it("builds custom field writes from custom: targets", () => {
    expect(customFieldValuesFromSubmission(fields, { teams: ["A", "B"], first: "Pat" })).toEqual([
      { definition_id: "abc", value: ["A", "B"] },
    ]);
  });
});

describe("keys and slugs", () => {
  it("slugifies titles", () => {
    expect(slugifyForm("VBS 2026 Sign-Up!")).toBe("vbs-2026-sign-up");
    expect(slugifyForm("???")).toBe("form");
  });
  it("makes field keys unique", () => {
    expect(uniqueFieldKey("name", ["name", "name_2"])).toBe("name_3");
    expect(uniqueFieldKey("email", [])).toBe("email");
  });
});
