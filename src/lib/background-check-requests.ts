// Ordering a background check: the lifecycle, and the rules about what a
// result may and may not do.
//
// Deliberately provider-agnostic. Churches use a national screening company, a
// Zapier-style connector, a denominational service, or a volunteer who walks
// the form to the county sheriff — and most small churches key the result in by
// hand. All of those produce the same six stages, so none of this file knows
// the name of a vendor.

export const REQUEST_STATUSES = [
  "requested",
  "consent_sent",
  "consent_signed",
  "submitted",
  "completed",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type RequestResult = "cleared" | "not_cleared";

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  requested: "Requested",
  consent_sent: "Consent sent",
  consent_signed: "Consent signed",
  submitted: "With the provider",
  completed: "Result received",
  cancelled: "Cancelled",
};

/** What the church should do next, in the words of the person who has to do it. */
export const NEXT_ACTION: Record<RequestStatus, string> = {
  requested: "Send them the consent form",
  consent_sent: "Waiting for them to sign",
  consent_signed: "Send it to your provider, then mark it sent",
  submitted: "Waiting on the provider",
  completed: "Nothing — this one is done",
  cancelled: "Nothing — this one was cancelled",
};

export const OPEN_STATUSES: RequestStatus[] = [
  "requested",
  "consent_sent",
  "consent_signed",
  "submitted",
];

export function isOpen(status: RequestStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

/**
 * The stages a request may move to next.
 *
 * A closed request is closed: reopening one by editing its status would lose
 * the paper trail of what was decided and when. Order another instead.
 */
const ALLOWED: Record<RequestStatus, RequestStatus[]> = {
  requested: ["consent_sent", "consent_signed", "submitted", "completed", "cancelled"],
  consent_sent: ["consent_signed", "submitted", "completed", "cancelled"],
  consent_signed: ["submitted", "completed", "cancelled"],
  submitted: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canAdvance(from: RequestStatus, to: RequestStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function advanceError(from: RequestStatus, to: RequestStatus): string | null {
  if (from === to) return null;
  if (canAdvance(from, to)) return null;
  if (!isOpen(from))
    return `This request is already ${REQUEST_STATUS_LABELS[from].toLowerCase()}. Start a new one instead.`;
  return `A request cannot go from ${REQUEST_STATUS_LABELS[from].toLowerCase()} back to ${REQUEST_STATUS_LABELS[to].toLowerCase()}.`;
}

// ---------------------------------------------------------------------------
// Reading a provider's vocabulary
// ---------------------------------------------------------------------------
const CLEARED_WORDS = ["cleared", "clear", "pass", "passed", "eligible", "approved", "complete"];
const NOT_CLEARED_WORDS = [
  "not_cleared",
  "not cleared",
  "notcleared",
  "consider",
  "fail",
  "failed",
  "flagged",
  "ineligible",
  "rejected",
  "denied",
  "adverse",
];
const IN_PROGRESS_WORDS = ["pending", "processing", "in_progress", "in progress", "submitted"];
const CANCELLED_WORDS = ["cancelled", "canceled", "withdrawn", "expired_request", "suspended"];

export type IncomingOutcome =
  | { kind: "result"; result: RequestResult }
  | { kind: "in_progress" }
  | { kind: "cancelled" }
  | { kind: "unknown" };

/**
 * Turn a provider's status word into something this platform understands.
 *
 * **A word this does not recognise is never guessed at.** Every provider spells
 * these differently, and the cost of reading an unfamiliar word as "cleared" is
 * somebody working with children who should not be. Unknown is returned, the
 * webhook rejects the delivery with a readable message, and a human decides.
 */
export function readOutcome(raw: string | null | undefined): IncomingOutcome {
  const s = (raw ?? "").trim().toLowerCase().replace(/-/g, "_");
  if (!s) return { kind: "unknown" };
  if (CLEARED_WORDS.includes(s)) return { kind: "result", result: "cleared" };
  if (NOT_CLEARED_WORDS.includes(s)) return { kind: "result", result: "not_cleared" };
  if (IN_PROGRESS_WORDS.includes(s)) return { kind: "in_progress" };
  if (CANCELLED_WORDS.includes(s)) return { kind: "cancelled" };
  return { kind: "unknown" };
}

/** Every word the webhook accepts, for the documentation and the error message. */
export function acceptedOutcomeWords(): string[] {
  return [...CLEARED_WORDS, ...NOT_CLEARED_WORDS, ...IN_PROGRESS_WORDS, ...CANCELLED_WORDS].sort();
}

// ---------------------------------------------------------------------------
// What a result is allowed to do to somebody's clearance
// ---------------------------------------------------------------------------
export type CurrentStanding = "none" | "pending" | "cleared" | "expired" | "not_cleared";

export type ApplyDecision =
  | { apply: true; status: "cleared" | "not_cleared" }
  | { apply: false; reason: string };

/**
 * May this result be written straight onto the person's clearance record?
 *
 * `not_cleared` always may: taking access away is never the dangerous
 * direction. `cleared` may too, EXCEPT over a standing `not_cleared` — a staff
 * member deliberately marked that person, and a webhook silently overturning a
 * human safeguarding decision is the worst thing this whole feature could do.
 * That case is held for a person to look at, with the result recorded on the
 * request either way so nothing is lost.
 */
export function decideApply(
  result: RequestResult,
  standing: CurrentStanding,
  source: "staff" | "webhook",
): ApplyDecision {
  if (result === "not_cleared") return { apply: true, status: "not_cleared" };
  if (standing === "not_cleared" && source === "webhook") {
    return {
      apply: false,
      reason:
        "This person is currently marked not cleared. A provider result cannot overturn that on its own — an administrator has to review it and clear them by hand.",
    };
  }
  return { apply: true, status: "cleared" };
}

// ---------------------------------------------------------------------------
// Stalled requests
// ---------------------------------------------------------------------------
export interface RequestLike {
  status: RequestStatus;
  requested_at: string;
  consent_sent_at?: string | null;
  consent_signed_at?: string | null;
  submitted_at?: string | null;
  last_nudged_at?: string | null;
}

/** How long each open stage may sit before somebody should chase it. */
export const STALL_DAYS: Record<string, number> = {
  requested: 7,
  consent_sent: 7,
  consent_signed: 3,
  submitted: 10,
};

function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / 86_400_000);
}

/** When did this request last actually move? */
export function daysSinceMoved(r: RequestLike, now = new Date()): number {
  const stamp =
    r.status === "submitted"
      ? r.submitted_at
      : r.status === "consent_signed"
        ? r.consent_signed_at
        : r.status === "consent_sent"
          ? r.consent_sent_at
          : r.requested_at;
  return daysSince(stamp ?? r.requested_at, now) ?? 0;
}

/**
 * Has this one been sitting too long?
 *
 * The point of the whole workflow: a check nobody chases is a volunteer who
 * quietly never gets cleared and a rota that quietly goes unfilled.
 */
export function isStalled(r: RequestLike, now = new Date()): boolean {
  if (!isOpen(r.status)) return false;
  const limit = STALL_DAYS[r.status];
  if (limit == null) return false;
  return daysSinceMoved(r, now) >= limit;
}

/** Open requests first, most-stalled at the top, then everything closed. */
export function sortRequests<T extends RequestLike>(rows: T[], now = new Date()): T[] {
  return [...rows].sort((a, b) => {
    const openA = isOpen(a.status) ? 0 : 1;
    const openB = isOpen(b.status) ? 0 : 1;
    if (openA !== openB) return openA - openB;
    if (openA === 0) return daysSinceMoved(b, now) - daysSinceMoved(a, now);
    return b.requested_at.localeCompare(a.requested_at);
  });
}

export interface RequestSummary {
  open: number;
  stalled: number;
  awaitingConsent: number;
  withProvider: number;
}

export function summarizeRequests(rows: RequestLike[], now = new Date()): RequestSummary {
  const open = rows.filter((r) => isOpen(r.status));
  return {
    open: open.length,
    stalled: open.filter((r) => isStalled(r, now)).length,
    awaitingConsent: open.filter((r) => r.status === "requested" || r.status === "consent_sent")
      .length,
    withProvider: open.filter((r) => r.status === "submitted").length,
  };
}

/** The personal consent link, relative so it works on any host. */
export function consentPath(slug: string, token: string): string {
  return `/forms/${slug}?consent=${encodeURIComponent(token)}`;
}
