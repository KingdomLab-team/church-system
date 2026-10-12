import { describe, expect, it } from "vitest";
import {
  autoMapColumns,
  detectImportKind,
  dryRun,
  errorReportCsv,
  isChild,
  missingRequired,
  normalizeMethod,
  normalizeMembership,
  parseCsv,
  parseDateTime,
  parseMoneyCents,
  projectRow,
  sourceKey,
} from "./pco-import";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and a BOM", () => {
    const { headers, rows } = parseCsv(
      '\uFEFFPerson ID,First Name,Notes\r\n1,"Pat","Says ""hi"", often"\r\n2,Sam,\r\n',
    );
    expect(headers).toEqual(["Person ID", "First Name", "Notes"]);
    expect(rows).toEqual([
      { "Person ID": "1", "First Name": "Pat", Notes: 'Says "hi", often' },
      { "Person ID": "2", "First Name": "Sam", Notes: "" },
    ]);
  });
});

describe("detectImportKind", () => {
  it("recognises each Planning Center export", () => {
    expect(detectImportKind(["Person ID", "First Name", "Last Name", "Email"])).toBe("people");
    expect(detectImportKind(["Donation ID", "Person ID", "Amount", "Fund", "Received At"])).toBe(
      "giving",
    );
    expect(detectImportKind(["Amount", "Fund", "Date"])).toBe("giving");
    expect(detectImportKind(["Group ID", "Name", "Group Type"])).toBe("groups");
    expect(detectImportKind(["Group ID", "Person ID", "Role"])).toBe("group_members");
    expect(detectImportKind(["Check-in ID", "Person ID", "Created At", "Location"])).toBe(
      "checkins",
    );
    expect(detectImportKind(["Household ID", "Household Name", "Address Street"])).toBe(
      "households",
    );
    expect(detectImportKind(["Foo", "Bar"])).toBeNull();
  });
});

describe("autoMapColumns", () => {
  it("maps synonyms, prefers the specific id, and never reuses a field", () => {
    const m = autoMapColumns(
      "people",
      [
        "Person ID",
        "ID",
        "First Name",
        "Last Name",
        "Email Address",
        "Mobile Phone Number",
        "Birthdate",
        "Shirt Size",
      ],
      [{ id: "cf1", label: "Shirt size", key: "shirt_size" }],
    );
    expect(m["Person ID"]).toEqual({ kind: "field", key: "source_id" });
    expect(m["ID"]).toEqual({ kind: "skip" });
    expect(m["Email Address"]).toEqual({ kind: "field", key: "email" });
    expect(m["Mobile Phone Number"]).toEqual({ kind: "field", key: "phone" });
    expect(m["Shirt Size"]).toEqual({ kind: "custom_field", definition_id: "cf1" });
  });
  it("reports missing required fields", () => {
    const m = autoMapColumns("giving", ["Donation ID", "Amount"]);
    expect(missingRequired("giving", m).map((f) => f.key)).toEqual(["fund", "received_at"]);
  });
  it("projects a row through the mapping and drops blanks", () => {
    const m = autoMapColumns("giving", ["Donation ID", "Amount", "Fund", "Received At", "Memo"]);
    expect(
      projectRow(
        { "Donation ID": "9", Amount: "$25.00", Fund: "General", "Received At": "", Memo: "x" },
        m,
      ),
    ).toEqual({
      source_id: "9",
      amount: "$25.00",
      fund: "General",
    });
  });
});

describe("normalisers", () => {
  it("money", () => {
    expect(parseMoneyCents("$1,234.56")).toBe(123456);
    expect(parseMoneyCents("25")).toBe(2500);
    expect(parseMoneyCents("2500", true)).toBe(2500);
    expect(parseMoneyCents("(10.00)")).toBe(-1000);
    expect(parseMoneyCents("abc")).toBeNull();
  });
  it("dates", () => {
    expect(parseDateTime("2024-03-07")).toBe("2024-03-07T12:00:00.000Z");
    expect(parseDateTime("3/7/2024")).toBe("2024-03-07T12:00:00.000Z");
    expect(parseDateTime("2024-03-07 10:00:00 UTC")).toBe("2024-03-07T10:00:00.000Z");
    expect(parseDateTime("2024-03-07T10:00:00Z")).toBe("2024-03-07T10:00:00.000Z");
    expect(parseDateTime("not a date")).toBeNull();
  });
  it("methods, memberships, roles, children", () => {
    expect(normalizeMethod("Check")).toBe("check");
    expect(normalizeMethod("Credit Card")).toBe("card");
    expect(normalizeMethod("Bank Transfer")).toBe("ach");
    expect(normalizeMethod("")).toBe("other");
    expect(normalizeMembership("Member")).toBe("member");
    expect(normalizeMembership("Non-Member")).toBe("visitor");
    expect(normalizeMembership("Former Member")).toBe("visitor");
    expect(isChild({ child: "true" })).toBe(true);
    expect(isChild({ birthdate: "2020-01-01" }, new Date("2026-01-01"))).toBe(true);
    expect(isChild({ birthdate: "1990-01-01" }, new Date("2026-01-01"))).toBe(false);
    expect(isChild({})).toBe(false);
  });
  it("source keys are stable", () => {
    expect(sourceKey("person", " 42 ")).toBe("person:42");
  });
});

describe("dryRun", () => {
  it("counts created, updated, skipped and errors, treating in-file duplicates as updates", () => {
    const s = dryRun(
      [{ source_id: "a" }, { source_id: "b" }, { source_id: "a" }, {}, { error: "Amount missing" }],
      new Set(["b"]),
    );
    expect(s).toEqual({
      created: 1,
      updated: 2,
      skipped: 1,
      errors: [{ row: 6, reason: "Amount missing" }],
    });
  });
  it("renders an error report", () => {
    expect(errorReportCsv([{ row: 3, reason: 'Bad "date"' }])).toBe('Row,Reason\n3,"Bad ""date"""');
  });
});
