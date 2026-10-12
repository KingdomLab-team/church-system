import { describe, expect, it } from "vitest";
import {
  coerceCustomFieldValue,
  formatCustomFieldValue,
  keyFromLabel,
  parseOptions,
  resolveFieldAccess,
  sortDefinitions,
  toIsoDate,
  valueMatchesFilter,
  type CustomFieldDefinition,
} from "./custom-fields";

function def(partial: Partial<CustomFieldDefinition>): CustomFieldDefinition {
  return {
    id: "d1",
    entity: "contact",
    key: "k",
    label: "Field",
    type: "text",
    options: [],
    help_text: null,
    required: false,
    sort_order: 0,
    visibility: "staff",
    archived_at: null,
    ...partial,
  };
}

describe("keyFromLabel", () => {
  it("snake-cases and strips punctuation", () => {
    expect(keyFromLabel("Background check date")).toBe("background_check_date");
    expect(keyFromLabel("  T-Shirt size! ")).toBe("t_shirt_size");
  });
  it("never starts with a digit and never returns empty", () => {
    expect(keyFromLabel("2024 class")).toBe("f_2024_class");
    expect(keyFromLabel("???")).toBe("field");
  });
});

describe("parseOptions", () => {
  it("splits on newlines and commas, trims, dedupes case-insensitively", () => {
    expect(parseOptions("Small, Medium\nLarge\n large , ")).toEqual(["Small", "Medium", "Large"]);
  });
});

describe("coerceCustomFieldValue", () => {
  it("clears optional values on empty input and rejects empty required ones", () => {
    expect(coerceCustomFieldValue(def({}), "  ")).toEqual({ ok: true, value: null });
    expect(coerceCustomFieldValue(def({ required: true }), "")).toMatchObject({ ok: false });
    expect(coerceCustomFieldValue(def({ type: "checkbox", required: true }), "")).toEqual({
      ok: true,
      value: false,
    });
  });
  it("numbers accept formatted input", () => {
    expect(coerceCustomFieldValue(def({ type: "number" }), "$1,250.50")).toEqual({
      ok: true,
      value: 1250.5,
    });
    expect(coerceCustomFieldValue(def({ type: "number" }), "abc")).toMatchObject({ ok: false });
  });
  it("dates normalise to YYYY-MM-DD", () => {
    expect(coerceCustomFieldValue(def({ type: "date" }), "3/7/2024")).toEqual({
      ok: true,
      value: "2024-03-07",
    });
    expect(coerceCustomFieldValue(def({ type: "date" }), "2024-02-30")).toMatchObject({
      ok: false,
    });
  });
  it("checkboxes understand yes/no spellings", () => {
    expect(coerceCustomFieldValue(def({ type: "checkbox" }), "Yes")).toEqual({
      ok: true,
      value: true,
    });
    expect(coerceCustomFieldValue(def({ type: "checkbox" }), "N")).toEqual({
      ok: true,
      value: false,
    });
    expect(coerceCustomFieldValue(def({ type: "checkbox" }), "maybe")).toMatchObject({ ok: false });
  });
  it("selects only accept configured options and keep canonical casing", () => {
    const d = def({ type: "single_select", options: ["Adult", "Youth"] });
    expect(coerceCustomFieldValue(d, "youth")).toEqual({ ok: true, value: "Youth" });
    expect(coerceCustomFieldValue(d, "Senior")).toMatchObject({ ok: false });
    const m = def({ type: "multi_select", options: ["Nursery", "Greeter", "Tech"] });
    expect(coerceCustomFieldValue(m, "tech; nursery, Tech")).toEqual({
      ok: true,
      value: ["Tech", "Nursery"],
    });
    expect(coerceCustomFieldValue(m, ["Greeter"])).toEqual({ ok: true, value: ["Greeter"] });
  });
  it("validates phone, email and url", () => {
    expect(coerceCustomFieldValue(def({ type: "phone" }), "(615) 555-0100")).toEqual({
      ok: true,
      value: "(615) 555-0100",
    });
    expect(coerceCustomFieldValue(def({ type: "phone" }), "12")).toMatchObject({ ok: false });
    expect(coerceCustomFieldValue(def({ type: "email" }), " Pat@Example.org ")).toEqual({
      ok: true,
      value: "pat@example.org",
    });
    expect(coerceCustomFieldValue(def({ type: "email" }), "nope")).toMatchObject({ ok: false });
    expect(coerceCustomFieldValue(def({ type: "url" }), "example.org/x")).toEqual({
      ok: true,
      value: "https://example.org/x",
    });
    expect(coerceCustomFieldValue(def({ type: "url" }), "not a url")).toMatchObject({ ok: false });
  });
  it("caps text length", () => {
    expect(coerceCustomFieldValue(def({ type: "text" }), "x".repeat(501))).toMatchObject({
      ok: false,
    });
  });
});

describe("toIsoDate", () => {
  it("handles the common spellings", () => {
    expect(toIsoDate("2024-01-05")).toBe("2024-01-05");
    expect(toIsoDate("1/5/24")).toBe("2024-01-05");
    expect(toIsoDate("12/31/1999")).toBe("1999-12-31");
    expect(toIsoDate("2024-01-05T10:00:00Z")).toBe("2024-01-05");
    expect(toIsoDate("January 5")).toBeNull();
  });
});

describe("formatCustomFieldValue", () => {
  it("renders each type for humans", () => {
    expect(formatCustomFieldValue("checkbox", true)).toBe("Yes");
    expect(formatCustomFieldValue("multi_select", ["A", "B"])).toBe("A, B");
    expect(formatCustomFieldValue("date", "2024-03-07")).toBe("3/7/2024");
    expect(formatCustomFieldValue("number", 12)).toBe("12");
    expect(formatCustomFieldValue("text", null)).toBe("");
  });
});

describe("resolveFieldAccess", () => {
  it("staff edit active fields and only read archived ones", () => {
    expect(resolveFieldAccess(def({}), "staff")).toBe("edit");
    expect(resolveFieldAccess(def({ archived_at: "2024-01-01" }), "staff")).toBe("read");
  });
  it("members never see staff-only fields or anyone else's record", () => {
    expect(resolveFieldAccess(def({ visibility: "staff" }), "member", true)).toBe("hidden");
    expect(resolveFieldAccess(def({ visibility: "member_editable" }), "member", false)).toBe(
      "hidden",
    );
  });
  it("members read visible fields and edit editable ones on their own record", () => {
    expect(resolveFieldAccess(def({ visibility: "member_visible" }), "member", true)).toBe("read");
    expect(resolveFieldAccess(def({ visibility: "member_editable" }), "member", true)).toBe("edit");
    expect(
      resolveFieldAccess(def({ visibility: "member_editable", archived_at: "x" }), "member", true),
    ).toBe("hidden");
  });
  it("anonymous viewers see nothing", () => {
    expect(resolveFieldAccess(def({ visibility: "member_editable" }), "anon", true)).toBe("hidden");
  });
});

describe("sortDefinitions", () => {
  it("orders active by sort_order, archived last", () => {
    const out = sortDefinitions([
      def({ id: "a", sort_order: 2, label: "A" }),
      def({ id: "z", sort_order: 0, label: "Z", archived_at: "x" }),
      def({ id: "b", sort_order: 1, label: "B" }),
    ]).map((d) => d.id);
    expect(out).toEqual(["b", "a", "z"]);
  });
});

describe("valueMatchesFilter", () => {
  it("matches selects exactly and text by contains", () => {
    expect(valueMatchesFilter("single_select", "Youth", "youth")).toBe(true);
    expect(valueMatchesFilter("single_select", "Youth", "you")).toBe(false);
    expect(valueMatchesFilter("text", "Plays piano", "piano")).toBe(true);
    expect(valueMatchesFilter("multi_select", ["Tech", "Nursery"], "nursery")).toBe(true);
    expect(valueMatchesFilter("checkbox", true, "yes")).toBe(true);
    expect(valueMatchesFilter("checkbox", false, "yes")).toBe(false);
  });
  it("an empty needle means has any value", () => {
    expect(valueMatchesFilter("text", "x", "")).toBe(true);
    expect(valueMatchesFilter("text", null, "")).toBe(false);
  });
});
