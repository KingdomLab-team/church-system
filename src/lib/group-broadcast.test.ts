import { describe, expect, it } from "vitest";
import {
  checkDraft,
  draftState,
  isLiveNow,
  myRsvp,
  nobodyHasAnswered,
  pushPreview,
  rsvpsForOccurrence,
  tallyRsvps,
  type RsvpLike,
} from "./group-broadcast";

const NOW = new Date("2026-09-12T12:00:00Z");

function rsvp(over: Partial<RsvpLike> = {}): RsvpLike {
  return { person_id: "p1", response: "yes", guests: 0, ...over };
}

describe("tallyRsvps", () => {
  it("COUNTS THE GUESTS SOMEBODY IS BRINGING", () => {
    // "Four of us are coming" is four chairs. A tally that says one is the
    // small wrongness that sends a group back to a group chat.
    const t = tallyRsvps([rsvp({ person_id: "a", guests: 3 }), rsvp({ person_id: "b" })]);
    expect(t.yes).toBe(2);
    expect(t.headcount).toBe(5);
  });

  it("does not count guests of somebody who is not coming", () => {
    const t = tallyRsvps([rsvp({ response: "no", guests: 4 })]);
    expect(t.headcount).toBe(0);
    expect(t.no).toBe(1);
  });

  it("splits the three answers", () => {
    const t = tallyRsvps([
      rsvp({ person_id: "a" }),
      rsvp({ person_id: "b", response: "no" }),
      rsvp({ person_id: "c", response: "maybe" }),
    ]);
    expect(t).toEqual({ yes: 1, no: 1, maybe: 1, headcount: 1, answered: 3 });
  });

  it("ignores a negative guest count", () => {
    expect(tallyRsvps([rsvp({ guests: -5 })]).headcount).toBe(1);
  });

  it("says nobody has answered rather than showing zero coming", () => {
    expect(nobodyHasAnswered(tallyRsvps([]))).toBe(true);
    expect(nobodyHasAnswered(tallyRsvps([rsvp({ response: "no" })]))).toBe(false);
  });
});

describe("per-occurrence answers", () => {
  const rows = [
    rsvp({ person_id: "a", occurrence_date: "2026-09-15" }),
    rsvp({ person_id: "b", occurrence_date: "2026-09-22" }),
    rsvp({ person_id: "c", occurrence_date: null }),
  ];

  it("keeps each week's answers apart", () => {
    // Saying yes to this Tuesday is not saying yes to every Tuesday.
    expect(rsvpsForOccurrence(rows, "2026-09-15").map((r) => r.person_id)).toEqual(["a"]);
    expect(rsvpsForOccurrence(rows, null).map((r) => r.person_id)).toEqual(["c"]);
  });

  it("finds my own answer, and copes with being signed out", () => {
    expect(myRsvp(rows, "b")?.person_id).toBe("b");
    expect(myRsvp(rows, "nobody")).toBeNull();
    expect(myRsvp(rows, null)).toBeNull();
  });
});

describe("checkDraft", () => {
  it("accepts an ordinary note", () => {
    expect(checkDraft({ title: "Bring a dessert", body: "Anything sweet." })).toBeNull();
  });

  it("refuses an empty one, in words a leader can act on", () => {
    expect(checkDraft({ title: "  ", body: "x" })?.message).toMatch(/subject line/);
    expect(checkDraft({ title: "x", body: "   " })?.message).toMatch(/Write something/);
  });

  it("refuses one too long to land on a phone", () => {
    expect(checkDraft({ title: "x".repeat(121), body: "y" })?.field).toBe("title");
    expect(checkDraft({ title: "x", body: "y".repeat(4001) })?.field).toBe("body");
  });

  it("refuses a schedule that ends before it starts", () => {
    expect(
      checkDraft({
        title: "x",
        body: "y",
        publishAt: "2026-09-20T00:00:00Z",
        expiresAt: "2026-09-19T00:00:00Z",
      })?.field,
    ).toBe("expiresAt");
  });
});

describe("pushPreview", () => {
  it("flattens whitespace so a notification is one line", () => {
    expect(pushPreview("Bring\n\n a  dessert")).toBe("Bring a dessert");
  });
  it("truncates with an ellipsis rather than cutting mid-sentence forever", () => {
    const long = "word ".repeat(60);
    const p = pushPreview(long, 20);
    expect(p.length).toBeLessThanOrEqual(20);
    expect(p.endsWith("…")).toBe(true);
  });
});

describe("draftState", () => {
  it("knows scheduled, live and finished apart", () => {
    expect(draftState({ publish_at: "2026-09-20T00:00:00Z" }, NOW)).toBe("scheduled");
    expect(draftState({ publish_at: "2026-09-01T00:00:00Z" }, NOW)).toBe("live");
    expect(
      draftState({ publish_at: "2026-09-01T00:00:00Z", expires_at: "2026-09-05T00:00:00Z" }, NOW),
    ).toBe("finished");
  });

  it("agrees with isLiveNow", () => {
    const a = { publish_at: "2026-09-01T00:00:00Z", expires_at: null };
    expect(isLiveNow(a, NOW)).toBe(true);
    expect(isLiveNow({ publish_at: "2026-10-01T00:00:00Z" }, NOW)).toBe(false);
  });
});
