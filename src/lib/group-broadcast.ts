// A group's own noticeboard: what its leader posts, what it is doing next, and
// who is coming.
//
// Everything here is leader-to-group, one direction. There is no member-to-member
// messaging and no reply, on purpose: threads bring moderation and minor-safety
// obligations that are a product decision, not something to arrive by accident
// because a group page had room for a text box.

export type RsvpResponse = "yes" | "no" | "maybe";

export const RSVP_LABELS: Record<RsvpResponse, string> = {
  yes: "Coming",
  no: "Can't make it",
  maybe: "Maybe",
};

export interface RsvpLike {
  person_id: string;
  response: RsvpResponse;
  guests: number;
  occurrence_date?: string | null;
}

export interface RsvpTally {
  yes: number;
  no: number;
  maybe: number;
  /** People coming, INCLUDING the guests they are bringing. */
  headcount: number;
  answered: number;
}

/**
 * What a leader needs to know: how many chairs.
 *
 * `headcount` counts guests, because "four of us are coming" is four chairs and
 * a tally that says one is the kind of small wrongness that makes people stop
 * trusting the number and go back to a group chat.
 */
export function tallyRsvps(rsvps: RsvpLike[]): RsvpTally {
  const t: RsvpTally = { yes: 0, no: 0, maybe: 0, headcount: 0, answered: rsvps.length };
  for (const r of rsvps) {
    t[r.response] += 1;
    if (r.response === "yes") t.headcount += 1 + Math.max(0, r.guests);
  }
  return t;
}

/** The answers for one occurrence of a repeating event. */
export function rsvpsForOccurrence(rsvps: RsvpLike[], occurrenceDate: string | null): RsvpLike[] {
  return rsvps.filter((r) => (r.occurrence_date ?? null) === occurrenceDate);
}

export function myRsvp(rsvps: RsvpLike[], personId: string | null | undefined): RsvpLike | null {
  if (!personId) return null;
  return rsvps.find((r) => r.person_id === personId) ?? null;
}

/** Nobody has answered yet — worth saying out loud rather than showing "0 coming". */
export function nobodyHasAnswered(t: RsvpTally): boolean {
  return t.answered === 0;
}

// ---------------------------------------------------------------------------
// What a leader may post
// ---------------------------------------------------------------------------
export interface DraftAnnouncement {
  title: string;
  body: string;
  publishAt?: string | null;
  expiresAt?: string | null;
}

export type DraftProblem =
  | { field: "title"; message: string }
  | { field: "body"; message: string }
  | { field: "expiresAt"; message: string };

/**
 * Check a draft before it is sent, in the words the leader needs.
 *
 * Pushed to a phone, so an empty or enormous one is a real problem rather than
 * a style question.
 */
export function checkDraft(d: DraftAnnouncement): DraftProblem | null {
  const title = d.title.trim();
  const body = d.body.trim();
  if (!title) return { field: "title", message: "Give it a subject line." };
  if (title.length > 120)
    return { field: "title", message: "Keep the subject under 120 characters." };
  if (!body) return { field: "body", message: "Write something to send." };
  if (body.length > 4000)
    return { field: "body", message: "That is very long for a phone notification." };
  if (d.publishAt && d.expiresAt && d.expiresAt <= d.publishAt)
    return { field: "expiresAt", message: "It cannot stop showing before it starts." };
  return null;
}

/** A one-line preview, which is all a push notification shows. */
export function pushPreview(body: string, max = 120): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Is this announcement live right now? */
export function isLiveNow(
  a: { publish_at: string; expires_at?: string | null },
  now = new Date(),
): boolean {
  const iso = now.toISOString();
  if (a.publish_at > iso) return false;
  return !a.expires_at || a.expires_at > iso;
}

/** Scheduled, live, or finished — for the leader's own list. */
export function draftState(
  a: { publish_at: string; expires_at?: string | null },
  now = new Date(),
): "scheduled" | "live" | "finished" {
  const iso = now.toISOString();
  if (a.publish_at > iso) return "scheduled";
  if (a.expires_at && a.expires_at <= iso) return "finished";
  return "live";
}
