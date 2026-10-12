// Pure Web Push logic (payload construction, preference gating, pruning).
// Shared by the server sender and the tests; nothing here touches the network.

// app_settings keys for the VAPID keypair. They live here rather than in
// push.server so callers can reference them without importing `web-push`,
// which is Node-only and breaks the client bundle.
export const VAPID_PUBLIC_KEY_SETTING = "app.vapid_public_key";
export const VAPID_PRIVATE_KEY_SETTING = "push.vapid_private_key";

export const PUSH_CATEGORIES = [
  "announcements",
  "group_updates",
  "serve",
  "checkin",
  "staff",
] as const;

export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export const PUSH_CATEGORY_META: Record<
  PushCategory,
  { label: string; help: string; staffOnly?: boolean }
> = {
  announcements: { label: "Announcements", help: "Church-wide news and updates." },
  group_updates: { label: "My groups", help: "Join approvals and updates from your groups." },
  serve: { label: "Serve reminders", help: "Confirmations and reminders for volunteer slots." },
  checkin: { label: "Check-in", help: "Confirmation when your child is checked in." },
  staff: { label: "Staff alerts", help: "New requests and check-out overrides.", staffOnly: true },
};

/** The push columns on `communication_preferences` (all default true). */
export interface PushPrefsRow {
  push_all: boolean;
  push_announcements: boolean;
  push_group_updates: boolean;
  push_serve: boolean;
  push_checkin: boolean;
  push_staff: boolean;
}

const CATEGORY_COLUMN: Record<PushCategory, keyof PushPrefsRow> = {
  announcements: "push_announcements",
  group_updates: "push_group_updates",
  serve: "push_serve",
  checkin: "push_checkin",
  staff: "push_staff",
};

/**
 * Honor the person's preferences. No row means they never changed anything,
 * so every category is on (the same default the email/SMS side uses).
 */
export function canSendPush(
  prefs: PushPrefsRow | null | undefined,
  category: PushCategory,
): boolean {
  if (!prefs) return true;
  if (!prefs.push_all) return false;
  return Boolean(prefs[CATEGORY_COLUMN[category]]);
}

export interface PushPayloadInput {
  title: string;
  body: string;
  /** In-app path to open on tap; defaults to the app home. */
  url?: string;
  /** Collapses repeated notifications about the same thing. */
  tag?: string;
  icon?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  icon: string;
  badge: string;
}

const MAX_TITLE = 80;
const MAX_BODY = 200;

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

/** Strip tags from rich text so an announcement body reads well as a preview. */
export function htmlToPreview(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Build the JSON the service worker's `push` handler expects. */
export function buildPushPayload(input: PushPayloadInput): PushPayload {
  const url = input.url && input.url.startsWith("/app") ? input.url : "/app";
  return {
    title: clip(input.title, MAX_TITLE) || "New message",
    body: clip(input.body, MAX_BODY),
    url,
    ...(input.tag ? { tag: input.tag.slice(0, 64) } : {}),
    icon: input.icon || "/app-icon/192",
    badge: "/app-icon/192",
  };
}

/**
 * 404 and 410 from a push service mean the subscription is gone for good
 * (uninstalled, permission revoked, endpoint expired). Anything else is a
 * transient or configuration error and the subscription is kept.
 */
export function shouldPruneSubscription(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
