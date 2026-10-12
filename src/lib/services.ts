// Worship service planning: pure logic shared by the admin screens, the app
// screens, the scheduler job and the tests. Nothing here touches the database.
//
// Deliberately NOT here: chord transposition. A chart is stored per key
// (`song_attachments.song_key`); see the migration header for why.

import { zonedDayKey } from "@/lib/timezone";

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------
export const PLAN_ITEM_TYPES = [
  "song",
  "header",
  "reading",
  "media",
  "announcement",
  "prayer",
  "sermon",
  "custom",
] as const;
export type PlanItemType = (typeof PLAN_ITEM_TYPES)[number];

export const PLAN_ITEM_TYPE_LABELS: Record<PlanItemType, string> = {
  song: "Song",
  header: "Section header",
  reading: "Scripture reading",
  media: "Video / media",
  announcement: "Announcement",
  prayer: "Prayer",
  sermon: "Sermon",
  custom: "Other",
};

export const ATTACHMENT_KINDS = [
  "chord_chart",
  "lead_sheet",
  "sheet_music",
  "audio",
  "rehearsal_track",
  "video",
  "other",
] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export const ATTACHMENT_KIND_LABELS: Record<AttachmentKind, string> = {
  chord_chart: "Chord chart",
  lead_sheet: "Lead sheet",
  sheet_music: "Sheet music",
  audio: "Audio",
  rehearsal_track: "Rehearsal track",
  video: "Video",
  other: "Other",
};

/** Attachments a scheduled volunteer would want to play along with. */
export const REHEARSAL_KINDS: AttachmentKind[] = ["audio", "rehearsal_track", "video"];

export type AssignmentStatus = "pending" | "accepted" | "declined";

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: "Awaiting reply",
  accepted: "Accepted",
  declined: "Declined",
};

/** Section types an arrangement sequence is built from. */
export const SEQUENCE_SECTION_TYPES = [
  "intro",
  "verse",
  "prechorus",
  "chorus",
  "bridge",
  "instrumental",
  "tag",
  "outro",
  "other",
] as const;
export type SequenceSectionType = (typeof SEQUENCE_SECTION_TYPES)[number];

export interface SequenceSection {
  id: string;
  label: string;
  type: SequenceSectionType;
}

// ---------------------------------------------------------------------------
// Arrangement sequences
// ---------------------------------------------------------------------------
/**
 * Read a stored sequence. Malformed rows yield an empty sequence rather than
 * throwing: a bad row must never blank a worship leader's plan on a Sunday
 * morning.
 */
export function parseSequence(raw: unknown): SequenceSection[] {
  const list = typeof raw === "string" ? safeJson(raw) : raw;
  if (!Array.isArray(list)) return [];
  const out: SequenceSection[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const label = typeof row.label === "string" ? row.label.trim() : "";
    if (!label) continue;
    const type = SEQUENCE_SECTION_TYPES.includes(row.type as SequenceSectionType)
      ? (row.type as SequenceSectionType)
      : "other";
    const id = typeof row.id === "string" && row.id ? row.id : `${out.length}`;
    out.push({ id, label, type });
  }
  return out;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** "Verse 1 · Chorus · Verse 2 · Chorus · Bridge" for a one-line summary. */
export function sequenceSummary(sections: SequenceSection[]): string {
  return sections.map((s) => s.label).join(" · ");
}

// ---------------------------------------------------------------------------
// Running time
// ---------------------------------------------------------------------------
export interface PlanItemTiming {
  id: string;
  sort_order: number;
  duration_seconds: number;
}

export interface TimedItem<T extends PlanItemTiming> {
  item: T;
  /** Seconds from the start of the service. */
  offsetSeconds: number;
  /** Absolute clock time, when the plan has a start time. */
  startsAt: Date | null;
}

/**
 * Lay items out on a clock so a planner can see, at a glance, that they are
 * eight minutes long. Items are ordered by `sort_order` first — the caller is
 * not required to have sorted them.
 */
export function layOutPlan<T extends PlanItemTiming>(
  items: T[],
  startsAt: Date | null = null,
): { items: TimedItem<T>[]; totalSeconds: number; endsAt: Date | null } {
  const ordered = sortItems(items);
  let offset = 0;
  const out: TimedItem<T>[] = [];
  for (const item of ordered) {
    out.push({
      item,
      offsetSeconds: offset,
      startsAt: startsAt ? new Date(startsAt.getTime() + offset * 1000) : null,
    });
    offset += Math.max(0, item.duration_seconds ?? 0);
  }
  return {
    items: out,
    totalSeconds: offset,
    endsAt: startsAt ? new Date(startsAt.getTime() + offset * 1000) : null,
  };
}

export function sortItems<T extends PlanItemTiming>(items: T[]): T[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
}

export function planTotalSeconds(items: { duration_seconds: number }[]): number {
  return items.reduce((n, i) => n + Math.max(0, i.duration_seconds ?? 0), 0);
}

/** "1:05:30" / "42:10" / "0:45". Durations are read at a glance, not parsed. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** "8 minutes over" / "3 minutes under" against a target length. */
export function timeAgainstTarget(
  totalSeconds: number,
  targetSeconds: number,
): { deltaSeconds: number; label: string } {
  const delta = totalSeconds - targetSeconds;
  const minutes = Math.round(Math.abs(delta) / 60);
  if (minutes === 0) return { deltaSeconds: delta, label: "on time" };
  return {
    deltaSeconds: delta,
    label: `${minutes} minute${minutes === 1 ? "" : "s"} ${delta > 0 ? "over" : "under"}`,
  };
}

// ---------------------------------------------------------------------------
// Reordering
// ---------------------------------------------------------------------------
/**
 * Move an item and return the full new ordering, renumbered from 0.
 *
 * Renumbering everything (rather than nudging neighbours) is what keeps drag
 * and drop honest: after any move the list is a clean 0..n-1, so two people
 * dragging at once cannot leave the plan with duplicate or negative positions.
 */
export function reorderItems<T extends PlanItemTiming>(
  items: T[],
  fromId: string,
  toIndex: number,
): T[] {
  const ordered = sortItems(items);
  const from = ordered.findIndex((i) => i.id === fromId);
  if (from === -1) return renumber(ordered);
  const bounded = Math.max(0, Math.min(ordered.length - 1, toIndex));
  const [moved] = ordered.splice(from, 1);
  ordered.splice(bounded, 0, moved);
  return renumber(ordered);
}

export function renumber<T extends PlanItemTiming>(items: T[]): T[] {
  return items.map((item, i) => ({ ...item, sort_order: i }));
}

/** Only the rows whose sort_order actually changed, so a save writes the minimum. */
export function changedOrder<T extends PlanItemTiming>(
  before: T[],
  after: T[],
): { id: string; sort_order: number }[] {
  const was = new Map(before.map((i) => [i.id, i.sort_order]));
  return after
    .filter((i) => was.get(i.id) !== i.sort_order)
    .map((i) => ({ id: i.id, sort_order: i.sort_order }));
}

// ---------------------------------------------------------------------------
// Assignment status transitions
// ---------------------------------------------------------------------------
export interface AssignmentLike {
  status: AssignmentStatus;
  person_id: string;
}

export type TransitionResult =
  | { ok: true; status: AssignmentStatus; declineReason: string | null }
  | { ok: false; reason: "not-yours" | "same-status" };

/**
 * Can this person make this change to this assignment?
 *
 * Kept pure and separate from RLS on purpose: the database refuses the write,
 * and this tells the UI *why* before it tries. Declining without a reason is
 * allowed — a volunteer who has to justify themselves stops replying at all —
 * but a blank reason is stored as null rather than an empty string, and
 * changing your mind back to accepted clears the old reason.
 */
export function respondToAssignment(
  assignment: AssignmentLike,
  actorId: string,
  next: AssignmentStatus,
  declineReason?: string,
): TransitionResult {
  if (assignment.person_id !== actorId) return { ok: false, reason: "not-yours" };
  if (assignment.status === next) return { ok: false, reason: "same-status" };
  const reason = (declineReason ?? "").trim();
  return {
    ok: true,
    status: next,
    declineReason: next === "declined" && reason ? reason : null,
  };
}

/** Counts for "who has not replied yet", the question staff actually ask. */
export function assignmentTally(assignments: { status: AssignmentStatus }[]): {
  pending: number;
  accepted: number;
  declined: number;
  total: number;
  allAnswered: boolean;
} {
  const tally = { pending: 0, accepted: 0, declined: 0 };
  for (const a of assignments) tally[a.status] += 1;
  const total = assignments.length;
  return { ...tally, total, allAnswered: total > 0 && tally.pending === 0 };
}

// ---------------------------------------------------------------------------
// Blockout dates
// ---------------------------------------------------------------------------
export interface Blockout {
  person_id: string;
  starts_on: string; // YYYY-MM-DD
  ends_on: string; // YYYY-MM-DD, inclusive
  reason?: string | null;
}

/**
 * Is this person unavailable on this date? Both ends are inclusive, which is
 * what a person means when they write "away 3rd to 10th".
 *
 * Dates are compared as YYYY-MM-DD strings, never as Date objects: a blockout
 * is a calendar fact, and turning it into an instant would make it drift by a
 * day for anyone west of the server.
 */
export function isBlockedOut(blockouts: Blockout[], personId: string, dayKey: string): boolean {
  return blockoutConflict(blockouts, personId, dayKey) != null;
}

export function blockoutConflict(
  blockouts: Blockout[],
  personId: string,
  dayKey: string,
): Blockout | null {
  return (
    blockouts.find(
      (b) => b.person_id === personId && b.starts_on <= dayKey && b.ends_on >= dayKey,
    ) ?? null
  );
}

/** The calendar day a plan falls on, in the church's zone. */
export function planDayKey(
  plan: { service_date: string | null; starts_at: string | null },
  timeZone: string,
): string | null {
  if (plan.service_date) return plan.service_date.slice(0, 10);
  if (plan.starts_at) return zonedDayKey(new Date(plan.starts_at), timeZone);
  return null;
}

// ---------------------------------------------------------------------------
// The scheduling matrix (positions down, dates across)
// ---------------------------------------------------------------------------
export interface MatrixPlan {
  id: string;
  title: string;
  service_date: string | null;
}
export interface MatrixPosition {
  id: string;
  name: string;
  team_id: string;
  sort_order: number;
}
export interface MatrixAssignment {
  plan_id: string;
  position_id: string;
  person_id: string;
  status: AssignmentStatus;
}

export interface MatrixCell {
  planId: string;
  positionId: string;
  assignments: MatrixAssignment[];
  /** Nobody scheduled, or everybody declined: the hole to fill. */
  isHole: boolean;
  /** Somebody was asked and declined, and nobody replaced them. Worse than a hole. */
  needsAttention: boolean;
}

/**
 * The screen worship pastors live in. Rows are positions, columns are upcoming
 * dates, and the point of it is to make the empty cells obvious.
 */
export function buildMatrix(
  plans: MatrixPlan[],
  positions: MatrixPosition[],
  assignments: MatrixAssignment[],
): { plans: MatrixPlan[]; positions: MatrixPosition[]; rows: MatrixCell[][]; holes: number } {
  const orderedPlans = [...plans].sort(
    (a, b) =>
      (a.service_date ?? "").localeCompare(b.service_date ?? "") || a.id.localeCompare(b.id),
  );
  const orderedPositions = [...positions].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  );
  let holes = 0;
  const rows = orderedPositions.map((position) =>
    orderedPlans.map((plan) => {
      const cell = assignments.filter(
        (a) => a.plan_id === plan.id && a.position_id === position.id,
      );
      const live = cell.filter((a) => a.status !== "declined");
      const isHole = live.length === 0;
      if (isHole) holes += 1;
      return {
        planId: plan.id,
        positionId: position.id,
        assignments: cell,
        isHole,
        needsAttention: isHole && cell.length > 0,
      };
    }),
  );
  return { plans: orderedPlans, positions: orderedPositions, rows, holes };
}

// ---------------------------------------------------------------------------
// CCLI usage reporting
// ---------------------------------------------------------------------------
export interface UsageRow {
  songId: string;
  title: string;
  ccliNumber: string | null;
  author: string | null;
  copyrightHolder: string | null;
  timesUsed: number;
  /** YYYY-MM-DD, ascending, deduplicated. */
  dates: string[];
  lastUsed: string | null;
}

export interface UsageInput {
  songId: string;
  title: string;
  ccliNumber: string | null;
  author: string | null;
  copyrightHolder: string | null;
  /** The plan's service date, YYYY-MM-DD. */
  serviceDate: string;
}

/**
 * Aggregate song usage over a date range for the CCLI report.
 *
 * Churches are contractually required to report usage to CCLI and doing it by
 * hand is miserable. Two rules that matter for the number they file:
 *   * the range is INCLUSIVE at both ends, because that is how a church reads
 *     "1 January to 31 March";
 *   * a song used twice in one service counts ONCE for that date. CCLI asks how
 *     many times a song was used in a service, not how many slots it filled.
 */
export function aggregateCcliUsage(
  uses: UsageInput[],
  range: { from: string; to: string },
): UsageRow[] {
  const bySong = new Map<string, UsageRow & { dateSet: Set<string> }>();
  for (const use of uses) {
    const date = use.serviceDate.slice(0, 10);
    if (date < range.from || date > range.to) continue;
    let row = bySong.get(use.songId);
    if (!row) {
      row = {
        songId: use.songId,
        title: use.title,
        ccliNumber: use.ccliNumber,
        author: use.author,
        copyrightHolder: use.copyrightHolder,
        timesUsed: 0,
        dates: [],
        lastUsed: null,
        dateSet: new Set<string>(),
      };
      bySong.set(use.songId, row);
    }
    row.dateSet.add(date);
  }
  return [...bySong.values()]
    .map(({ dateSet, ...row }) => {
      const dates = [...dateSet].sort();
      return {
        ...row,
        dates,
        timesUsed: dates.length,
        lastUsed: dates.length ? dates[dates.length - 1] : null,
      };
    })
    .sort((a, b) => b.timesUsed - a.timesUsed || a.title.localeCompare(b.title));
}

/** Usage count and last-used date per song, for the library listing. */
export function usageBySong(
  uses: UsageInput[],
): Map<string, { count: number; last: string | null }> {
  const out = new Map<string, { count: number; last: string | null }>();
  for (const row of aggregateCcliUsage(uses, { from: "0000-01-01", to: "9999-12-31" })) {
    out.set(row.songId, { count: row.timesUsed, last: row.lastUsed });
  }
  return out;
}

/** The CCLI report as CSV rows, header first. */
export function ccliUsageCsvRows(rows: UsageRow[]): string[][] {
  return [
    ["Song", "CCLI number", "Author", "Copyright holder", "Times used", "Dates"],
    ...rows.map((r) => [
      r.title,
      r.ccliNumber ?? "",
      r.author ?? "",
      r.copyrightHolder ?? "",
      String(r.timesUsed),
      r.dates.join(" "),
    ]),
  ];
}

// ---------------------------------------------------------------------------
// Library search
// ---------------------------------------------------------------------------
export interface SearchableSong {
  id: string;
  title: string;
  alternate_titles?: string[] | null;
  author?: string | null;
  ccli_number?: string | null;
  themes?: string[] | null;
  is_active?: boolean;
}

/**
 * Search by title, alternate title, author, CCLI number or theme. Fields are
 * joined with a separator that cannot appear in one of them, so a query can
 * never match by straddling two fields.
 */
export function searchSongs<T extends SearchableSong>(songs: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return songs;
  return songs.filter((s) => {
    const haystack = [
      s.title,
      ...(s.alternate_titles ?? []),
      s.author ?? "",
      s.ccli_number ?? "",
      ...(s.themes ?? []),
    ]
      .join(" ␟ ")
      .toLowerCase();
    return haystack.includes(q);
  });
}
