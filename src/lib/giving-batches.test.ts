import { describe, expect, it } from "vitest";
import {
  campaignPercent,
  giftCountsToward,
  periodsBetween,
  pledgeTotalCents,
  reconcileBatch,
  statementIncludesManualGifts,
  validateBatchEntry,
} from "./giving-batches";

describe("reconcileBatch", () => {
  const entries = [
    { amount_cents: 2000, payment_method: "cash" },
    { amount_cents: 10000, payment_method: "check", check_number: "1042" },
    { amount_cents: 500, payment_method: "other" },
  ];
  it("totals by method and reports the difference", () => {
    const r = reconcileBatch(12500, entries);
    expect(r).toMatchObject({
      entered_cents: 12500,
      cash_cents: 2000,
      check_cents: 10000,
      count: 3,
      difference_cents: 0,
      reconciled: true,
    });
  });
  it("does not reconcile when short, over, or without an expected total", () => {
    expect(reconcileBatch(13000, entries)).toMatchObject({
      difference_cents: -500,
      reconciled: false,
    });
    expect(reconcileBatch(12000, entries)).toMatchObject({
      difference_cents: 500,
      reconciled: false,
    });
    expect(reconcileBatch(null, entries)).toMatchObject({
      difference_cents: null,
      reconciled: false,
    });
  });
  it("an empty batch with expected 0 reconciles", () => {
    expect(reconcileBatch(0, []).reconciled).toBe(true);
  });
});

describe("validateBatchEntry", () => {
  it("requires a positive amount, a manual method and a fund", () => {
    expect(
      validateBatchEntry({
        amount_cents: 0,
        payment_method: "cash",
        check_number: "",
        fund: "General",
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateBatchEntry({
        amount_cents: 500,
        payment_method: "card",
        check_number: "",
        fund: "General",
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateBatchEntry({ amount_cents: 500, payment_method: "cash", check_number: "", fund: "" }),
    ).toMatchObject({ ok: false });
    expect(
      validateBatchEntry({
        amount_cents: 500,
        payment_method: "check",
        check_number: "1042",
        fund: "General",
      }),
    ).toEqual({ ok: true });
  });
});

describe("campaigns", () => {
  const c = {
    id: "c1",
    name: "Roof",
    fund: "Building Fund",
    goal_cents: 1_000_000,
    starts_on: "2026-01-01",
    ends_on: "2026-06-30",
  };
  it("counts tagged gifts, and untagged gifts to the fund inside the window", () => {
    expect(
      giftCountsToward(c, {
        fund: "General Fund",
        donated_at: "2026-02-01T00:00:00Z",
        campaign_id: "c1",
      }),
    ).toBe(true);
    expect(giftCountsToward(c, { fund: "Building Fund", donated_at: "2026-02-01T00:00:00Z" })).toBe(
      true,
    );
    expect(giftCountsToward(c, { fund: "Building Fund", donated_at: "2025-12-31T23:00:00Z" })).toBe(
      false,
    );
    expect(giftCountsToward(c, { fund: "Building Fund", donated_at: "2026-06-30T20:00:00Z" })).toBe(
      true,
    );
    expect(giftCountsToward(c, { fund: "Building Fund", donated_at: "2026-07-01T00:00:00Z" })).toBe(
      false,
    );
    expect(giftCountsToward(c, { fund: "General Fund", donated_at: "2026-02-01T00:00:00Z" })).toBe(
      false,
    );
    expect(
      giftCountsToward(c, {
        fund: "Building Fund",
        donated_at: "2026-02-01T00:00:00Z",
        campaign_id: "other",
      }),
    ).toBe(false);
  });
  it("percent is capped at 100", () => {
    expect(campaignPercent(250_000, 1_000_000)).toBe(25);
    expect(campaignPercent(2_000_000, 1_000_000)).toBe(100);
    expect(campaignPercent(10, 0)).toBe(0);
  });
  it("pledge totals follow the schedule", () => {
    expect(periodsBetween("2026-01-01", "2026-06-30", "monthly")).toBe(6);
    expect(periodsBetween("2026-01-01", "2026-01-29", "weekly")).toBe(5);
    expect(periodsBetween("2026-01-01", "2027-12-31", "yearly")).toBe(2);
    expect(
      pledgeTotalCents(
        { amount_cents: 10000, frequency: "monthly", start_on: "2026-01-01", end_on: null },
        c,
      ),
    ).toBe(60000);
    expect(
      pledgeTotalCents(
        { amount_cents: 50000, frequency: "one_time", start_on: null, end_on: null },
        c,
      ),
    ).toBe(50000);
    expect(
      pledgeTotalCents(
        { amount_cents: 10000, frequency: "weekly", start_on: null, end_on: null },
        { ends_on: null },
      ),
    ).toBe(10000);
  });
});

describe("statements include manual gifts", () => {
  it("cash and check rows count the same as Stripe rows", () => {
    const rows = [
      {
        id: "1",
        amount_cents: 5000,
        fund: "General Fund",
        is_recurring: false,
        donated_at: "2026-01-10T10:00:00Z",
        payment_method: "card",
      },
      {
        id: "2",
        amount_cents: 2500,
        fund: "General Fund",
        is_recurring: false,
        donated_at: "2026-02-01T10:00:00Z",
        payment_method: "cash",
      },
      {
        id: "3",
        amount_cents: 10000,
        fund: "Missions",
        is_recurring: false,
        donated_at: "2026-03-01T10:00:00Z",
        payment_method: "check",
      },
      {
        id: "4",
        amount_cents: 999,
        fund: "Missions",
        is_recurring: false,
        donated_at: "2025-03-01T10:00:00Z",
        payment_method: "check",
      },
    ];
    expect(statementIncludesManualGifts(rows, 2026)).toEqual({
      total_cents: 17500,
      manual_cents: 12500,
      online_cents: 5000,
    });
  });
});
