import { describe, expect, it } from "vitest";
import {
  acceptedOutcomeWords,
  advanceError,
  canAdvance,
  consentPath,
  daysSinceMoved,
  decideApply,
  isOpen,
  isStalled,
  readOutcome,
  sortRequests,
  summarizeRequests,
  type RequestLike,
} from "./background-check-requests";

function req(over: Partial<RequestLike> = {}): RequestLike {
  return { status: "requested", requested_at: "2026-09-01T00:00:00Z", ...over };
}
const NOW = new Date("2026-09-12T00:00:00Z");

describe("lifecycle", () => {
  it("moves forward through the stages", () => {
    expect(canAdvance("requested", "consent_sent")).toBe(true);
    expect(canAdvance("consent_signed", "submitted")).toBe(true);
    expect(canAdvance("submitted", "completed")).toBe(true);
  });

  it("lets a church skip stages it does not use", () => {
    // Plenty of churches hand somebody a paper form and post it the same day.
    // A workflow that insists on every stage just gets worked around.
    expect(canAdvance("requested", "submitted")).toBe(true);
    expect(canAdvance("requested", "completed")).toBe(true);
  });

  it("never goes backwards", () => {
    expect(canAdvance("submitted", "requested")).toBe(false);
    expect(advanceError("submitted", "consent_sent")).toMatch(/cannot go from/);
  });

  it("REFUSES to reopen a finished request", () => {
    // Editing a closed request's status would quietly lose the record of what
    // was decided and when. Order another one.
    expect(canAdvance("completed", "submitted")).toBe(false);
    expect(canAdvance("cancelled", "requested")).toBe(false);
    expect(advanceError("completed", "submitted")).toMatch(/Start a new one/);
  });

  it("says nothing when the status is unchanged", () => {
    expect(advanceError("submitted", "submitted")).toBeNull();
  });

  it("knows which stages are still live", () => {
    expect(isOpen("consent_sent")).toBe(true);
    expect(isOpen("completed")).toBe(false);
    expect(isOpen("cancelled")).toBe(false);
  });
});

describe("reading a provider's vocabulary", () => {
  it("understands the common spellings of a pass", () => {
    for (const w of ["cleared", "CLEAR", "pass", "Eligible", "approved"]) {
      expect(readOutcome(w)).toEqual({ kind: "result", result: "cleared" });
    }
  });

  it("understands the common spellings of a fail", () => {
    for (const w of ["not_cleared", "not cleared", "consider", "FAILED", "adverse"]) {
      expect(readOutcome(w)).toEqual({ kind: "result", result: "not_cleared" });
    }
  });

  it("treats hyphens and spacing as noise", () => {
    expect(readOutcome("in-progress")).toEqual({ kind: "in_progress" });
    expect(readOutcome("  Pending  ")).toEqual({ kind: "in_progress" });
  });

  it("NEVER GUESSES at a word it does not know", () => {
    // The whole safety argument for accepting webhooks from any provider. A
    // word read optimistically is somebody working with children who should
    // not be.
    expect(readOutcome("mostly_fine")).toEqual({ kind: "unknown" });
    expect(readOutcome("")).toEqual({ kind: "unknown" });
    expect(readOutcome(null)).toEqual({ kind: "unknown" });
    expect(readOutcome(undefined)).toEqual({ kind: "unknown" });
  });

  it("can list what it accepts, for the docs and the error message", () => {
    const words = acceptedOutcomeWords();
    expect(words).toContain("cleared");
    expect(words).toContain("consider");
    expect(words.length).toBeGreaterThan(10);
  });
});

describe("what a result may do to somebody's clearance", () => {
  it("always lets a fail take access away", () => {
    for (const standing of ["none", "pending", "cleared", "expired", "not_cleared"] as const) {
      expect(decideApply("not_cleared", standing, "webhook")).toEqual({
        apply: true,
        status: "not_cleared",
      });
    }
  });

  it("lets a pass clear somebody who has no standing decision against them", () => {
    for (const standing of ["none", "pending", "cleared", "expired"] as const) {
      expect(decideApply("cleared", standing, "webhook")).toEqual({
        apply: true,
        status: "cleared",
      });
    }
  });

  it("WILL NOT let a webhook overturn a staff member's 'not cleared'", () => {
    // The worst thing this feature could do: a machine silently undoing a
    // human safeguarding decision. Held for a person to look at instead.
    const d = decideApply("cleared", "not_cleared", "webhook");
    expect(d.apply).toBe(false);
    expect("reason" in d && d.reason).toMatch(/administrator/);
  });

  it("…but an administrator working by hand still can", () => {
    expect(decideApply("cleared", "not_cleared", "staff")).toEqual({
      apply: true,
      status: "cleared",
    });
  });
});

describe("stalled requests", () => {
  it("counts from when the request last actually moved, not when it opened", () => {
    const r = req({
      status: "submitted",
      requested_at: "2026-08-01T00:00:00Z",
      submitted_at: "2026-09-10T00:00:00Z",
    });
    expect(daysSinceMoved(r, NOW)).toBe(2);
    expect(isStalled(r, NOW)).toBe(false);
  });

  it("flags one that has been sitting too long", () => {
    expect(isStalled(req({ requested_at: "2026-09-01T00:00:00Z" }), NOW)).toBe(true);
    expect(isStalled(req({ requested_at: "2026-09-10T00:00:00Z" }), NOW)).toBe(false);
  });

  it("never nags about a finished one", () => {
    expect(isStalled(req({ status: "completed", requested_at: "2020-01-01T00:00:00Z" }), NOW)).toBe(
      false,
    );
    expect(isStalled(req({ status: "cancelled", requested_at: "2020-01-01T00:00:00Z" }), NOW)).toBe(
      false,
    );
  });

  it("falls back to the request date when a stage stamp is missing", () => {
    expect(daysSinceMoved(req({ status: "consent_sent", consent_sent_at: null }), NOW)).toBe(11);
  });

  it("puts the open ones first, most neglected at the top", () => {
    const rows = [
      req({ status: "completed", requested_at: "2026-09-11T00:00:00Z" }),
      req({ status: "requested", requested_at: "2026-09-09T00:00:00Z" }),
      req({ status: "requested", requested_at: "2026-08-01T00:00:00Z" }),
    ];
    expect(sortRequests(rows, NOW).map((r) => r.requested_at)).toEqual([
      "2026-08-01T00:00:00Z",
      "2026-09-09T00:00:00Z",
      "2026-09-11T00:00:00Z",
    ]);
  });

  it("summarizes what still needs doing", () => {
    const s = summarizeRequests(
      [
        req({ requested_at: "2026-08-01T00:00:00Z" }),
        req({ status: "consent_sent", consent_sent_at: "2026-09-11T00:00:00Z" }),
        req({ status: "submitted", submitted_at: "2026-09-11T00:00:00Z" }),
        req({ status: "completed" }),
      ],
      NOW,
    );
    expect(s).toEqual({ open: 3, stalled: 1, awaitingConsent: 2, withProvider: 1 });
  });
});

describe("consentPath", () => {
  it("builds a relative link so it works on any host", () => {
    expect(consentPath("volunteer-consent", "abc123")).toBe(
      "/forms/volunteer-consent?consent=abc123",
    );
  });
  it("escapes a token that would otherwise break the query string", () => {
    expect(consentPath("f", "a b&c")).toBe("/forms/f?consent=a%20b%26c");
  });
});
