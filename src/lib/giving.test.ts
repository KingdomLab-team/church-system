import { describe, expect, it } from "vitest";
import {
  formatAxisDollars,
  countsTowardGiving,
  donationStatus,
  failedOnly,
  givingYears,
  isValidGiftCents,
  parseDollarsToCents,
  pendingOnly,
  settledOnly,
  summarizeYear,
  ytdTotal,
  type DonationLike,
} from "./giving";

const rows = [
  {
    id: "1",
    amount_cents: 5000,
    fund: "General Fund",
    is_recurring: false,
    donated_at: "2026-01-10T10:00:00Z",
  },
  {
    id: "2",
    amount_cents: 2500,
    fund: "Missions",
    is_recurring: true,
    donated_at: "2026-03-01T10:00:00Z",
  },
  {
    id: "3",
    amount_cents: 10000,
    fund: "General Fund",
    is_recurring: false,
    donated_at: "2025-12-24T10:00:00Z",
  },
  {
    id: "4",
    amount_cents: 2500,
    fund: "Missions",
    is_recurring: true,
    donated_at: "2026-02-01T10:00:00Z",
  },
];

describe("parseDollarsToCents", () => {
  it("parses common inputs", () => {
    expect(parseDollarsToCents("25")).toBe(2500);
    expect(parseDollarsToCents("25.5")).toBe(2550);
    expect(parseDollarsToCents("$1,000.00")).toBe(100000);
  });
  it("rejects garbage", () => {
    expect(parseDollarsToCents("")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
    expect(parseDollarsToCents("1.234")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
  });
  it("enforces the $1 to $50,000 range", () => {
    expect(isValidGiftCents(99)).toBe(false);
    expect(isValidGiftCents(100)).toBe(true);
    expect(isValidGiftCents(5_000_000)).toBe(true);
    expect(isValidGiftCents(5_000_001)).toBe(false);
    expect(isValidGiftCents(null)).toBe(false);
  });
});

describe("summarizeYear", () => {
  it("totals a year and breaks it down by fund, oldest first", () => {
    const s = summarizeYear(rows, 2026);
    expect(s.count).toBe(3);
    expect(s.total_cents).toBe(10000);
    expect(s.by_fund).toEqual([
      { fund: "General Fund", total_cents: 5000, count: 1 },
      { fund: "Missions", total_cents: 5000, count: 2 },
    ]);
    expect(s.donations.map((d) => d.id)).toEqual(["1", "4", "2"]);
  });
  it("lists years newest first and computes YTD", () => {
    expect(givingYears(rows)).toEqual([2026, 2025]);
    expect(ytdTotal(rows, new Date("2026-06-01T00:00:00Z"))).toBe(10000);
    expect(ytdTotal(rows, new Date("2025-06-01T00:00:00Z"))).toBe(10000);
  });
});

// ---------------------------------------------------------------------------
// ACH: a gift can be pending, and a settled-looking gift can later fail.
//
// The rule these guard: A YEAR-END STATEMENT THAT COUNTS A FAILED ACH GIFT IS A
// TAX PROBLEM for the giver. Only settled gifts are ever totalled.
// ---------------------------------------------------------------------------
describe("donation status", () => {
  const base = { fund: "General Fund", is_recurring: false };

  it("treats a gift with no status as settled — every row predating ACH was a card", () => {
    expect(donationStatus({ status: undefined })).toBe("succeeded");
    expect(donationStatus({ status: null })).toBe("succeeded");
    expect(countsTowardGiving({ status: null })).toBe(true);
  });

  it("refuses to call a status it does not understand 'arrived'", () => {
    // Only three values can reach here through the CHECK constraint, but if one
    // ever did, counting unexplained money as given is the answer that ends up
    // on somebody's tax return. It reads as pending: visible, never totalled.
    expect(donationStatus({ status: "chargeback" })).toBe("pending");
    expect(countsTowardGiving({ status: "chargeback" })).toBe(false);
  });

  it("is not fooled by casing or stray whitespace from the database", () => {
    expect(donationStatus({ status: " Pending " })).toBe("pending");
    expect(donationStatus({ status: "FAILED" })).toBe("failed");
  });

  it("counts only settled gifts", () => {
    expect(countsTowardGiving({ status: "succeeded" })).toBe(true);
    expect(countsTowardGiving({ status: "pending" })).toBe(false);
    expect(countsTowardGiving({ status: "failed" })).toBe(false);
  });

  it("splits a mixed list three ways", () => {
    const rows: DonationLike[] = [
      {
        id: "1",
        amount_cents: 100,
        donated_at: "2026-01-01",
        status: "succeeded" as const,
        ...base,
      },
      { id: "2", amount_cents: 200, donated_at: "2026-01-02", status: "pending" as const, ...base },
      { id: "3", amount_cents: 400, donated_at: "2026-01-03", status: "failed" as const, ...base },
      { id: "4", amount_cents: 800, donated_at: "2026-01-04", ...base },
    ];
    expect(settledOnly(rows).map((d) => d.id)).toEqual(["1", "4"]);
    expect(pendingOnly(rows).map((d) => d.id)).toEqual(["2"]);
    expect(failedOnly(rows).map((d) => d.id)).toEqual(["3"]);
  });
});

describe("a year's statement with unsettled gifts", () => {
  const rows = [
    {
      id: "ok1",
      amount_cents: 10_000,
      donated_at: "2026-02-01T00:00:00Z",
      status: "succeeded" as const,
      fund: "General Fund",
      is_recurring: false,
    },
    {
      id: "ok2",
      amount_cents: 5_000,
      donated_at: "2026-03-01T00:00:00Z",
      status: "succeeded" as const,
      fund: "Missions",
      is_recurring: false,
    },
    {
      id: "pend",
      amount_cents: 25_000,
      donated_at: "2026-04-01T00:00:00Z",
      status: "pending" as const,
      fund: "General Fund",
      is_recurring: false,
    },
    {
      id: "fail",
      amount_cents: 50_000,
      donated_at: "2026-05-01T00:00:00Z",
      status: "failed" as const,
      fund: "General Fund",
      is_recurring: false,
    },
  ];

  it("TOTALS ONLY WHAT ARRIVED — never a failed or pending gift", () => {
    const s = summarizeYear(rows, 2026);
    expect(s.total_cents).toBe(15_000);
    expect(s.count).toBe(2);
  });

  it("keeps a failed gift off the statement's rows entirely", () => {
    expect(summarizeYear(rows, 2026).donations.map((d) => d.id)).toEqual(["ok1", "ok2"]);
  });

  it("keeps a failed gift out of the per-fund breakdown", () => {
    const general = summarizeYear(rows, 2026).by_fund.find((f) => f.fund === "General Fund");
    // 10,000 only: not the 25,000 pending or the 50,000 that failed.
    expect(general?.total_cents).toBe(10_000);
    expect(general?.count).toBe(1);
  });

  it("still REPORTS what is pending and what failed, so a church can see it", () => {
    const s = summarizeYear(rows, 2026);
    expect(s.pending_cents).toBe(25_000);
    expect(s.pending_count).toBe(1);
    expect(s.failed_count).toBe(1);
  });

  it("excludes unsettled gifts from the year-to-date total a giver is shown", () => {
    expect(ytdTotal(rows, new Date("2026-06-01T00:00:00Z"))).toBe(15_000);
  });

  it("does not offer a statement year that has only failed gifts", () => {
    const onlyFailed = [
      {
        id: "f",
        amount_cents: 100,
        donated_at: "2019-01-01T00:00:00Z",
        status: "failed" as const,
        fund: "General Fund",
        is_recurring: false,
      },
      ...rows,
    ];
    expect(givingYears(onlyFailed)).not.toContain(2019);
    expect(givingYears(onlyFailed)).toContain(2026);
  });
});

describe("formatAxisDollars", () => {
  it("shows small amounts as dollars instead of a row of $0k", () => {
    expect(formatAxisDollars(0)).toBe("$0");
    expect(formatAxisDollars(250)).toBe("$250");
    expect(formatAxisDollars(999)).toBe("$999");
  });
  it("abbreviates thousands and millions without trailing zeros", () => {
    expect(formatAxisDollars(1000)).toBe("$1k");
    expect(formatAxisDollars(1500)).toBe("$1.5k");
    expect(formatAxisDollars(2_400_000)).toBe("$2.4M");
  });
});
