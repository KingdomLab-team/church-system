// Editable public-site content (homepage copy, About mission/beliefs, Visit
// FAQ/parking, per-page hero headings, hero rotation).
//
// Same two-layer model as `church-settings.ts`: generic build-time defaults
// (defined here — never church-specific) merged under runtime values stored as
// JSON strings in `app_settings` under `site.*` keys. All keys live under the
// `site.*` prefix so the editor RLS allowlist (`is_editable_setting_key`)
// already permits content editors to manage them, and all are read server-side
// in the root loader (via `PUBLIC_SETTING_KEYS`) so public pages get them
// SSR-correct with no client `app_settings` query.
//
// Copy defaults may embed `{{church.*}}` tokens; pages resolve them with
// `resolveTemplate` / `useTemplate` so generic copy carries church-specific
// bits without hardcoding any one church.
//
// Everything here is pure and dependency-free so it runs identically during
// SSR and in the browser.

import {
  DEFAULT_HERO_SENTINEL,
  HERO_KEYS,
  intervalMs as legacyIntervalMs,
  isValidPeriod,
  parseImages,
  type HeroImage,
} from "@/lib/hero-images";

/* --------------------------------- types -------------------------------- */

export interface TitleBody {
  title: string;
  body: string;
}

export interface HomeHero {
  /** First headline line (regular foreground). */
  titleLine1: string;
  /** Second headline line (accent color). */
  titleLine2: string;
  subtitle: string;
}

/** Which homepage sections render. The hero itself is always shown. */
export interface HomeSections {
  pillars: boolean;
  services: boolean;
  livestream: boolean;
  events: boolean;
  facebook: boolean;
  cta: boolean;
}

export interface HomePillars {
  eyebrow: string;
  heading: string;
  subtitle: string;
  items: TitleBody[];
}

export interface HomeServices {
  eyebrow: string;
  heading: string;
  body: string;
  features: TitleBody[];
}

export interface HomeCta {
  title: string;
  titleAccent: string;
  body: string;
}

export interface PageHeroCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface VisitParking {
  /** Optional map/aerial image; empty = no image. */
  imageUrl: string;
  /** Directions rows (parking, entrances, accessibility…). */
  items: TitleBody[];
}

export interface ServiceTimeEntry {
  /** e.g. "Sunday School" */
  label: string;
  /** e.g. "9:00 AM" — empty when the line couldn't be split. */
  time: string;
}

export interface SiteContent {
  homeHero: HomeHero;
  homeSections: HomeSections;
  homePillars: HomePillars;
  homeServices: HomeServices;
  homeCta: HomeCta;
  /** Per-page overrides for the `PageHero` banner, keyed by page id. */
  pageHeroes: Record<string, Partial<PageHeroCopy>>;
  aboutMission: TitleBody;
  aboutBeliefs: TitleBody[];
  visitFaq: FaqItem[];
  visitParking: VisitParking;
  /** Homepage hero rotation, resolved from settings (enabled images only). */
  hero: { images: string[]; intervalMs: number };
  /**
   * The "Effective date" line on /privacy and /terms, editable at
   * Admin → Settings → Website. It used to be a date hardcoded in both
   * routes, so every install published the same one on legal text it had
   * never reviewed. Empty means "show no date", which is honest for a
   * church that has not had the pages looked at yet.
   */
  legalEffectiveDate: string;
}

/* --------------------------------- keys --------------------------------- */

export const SITE_CONTENT_KEYS = {
  homeHero: "site.home.hero",
  homeSections: "site.home.sections",
  homePillars: "site.home.pillars",
  homeServices: "site.home.services",
  homeCta: "site.home.cta",
  pageHeroes: "site.page_heroes",
  aboutMission: "site.about.mission",
  aboutBeliefs: "site.about.beliefs",
  visitFaq: "site.visit.faq",
  visitParking: "site.visit.parking",
  heroIntervalSeconds: "site.hero_interval_seconds",
  legalEffectiveDate: "site.legal_effective_date",
} as const;

/* -------------------------------- defaults ------------------------------ */
// Generic, non-denominational placeholder copy. Every default must be true for
// ANY church — no service times, music styles, buildings, or doctrine.

export const DEFAULT_HOME_HERO: HomeHero = {
  titleLine1: "Come as you are.",
  titleLine2: "Find a home here.",
  subtitle:
    "{{church.name}} is a warm community of faith — gathering each week to worship, grow, and serve our neighbors together.",
};

export const DEFAULT_HOME_SECTIONS: HomeSections = {
  pillars: true,
  services: true,
  livestream: true,
  events: true,
  facebook: true,
  cta: true,
};

export const DEFAULT_HOME_PILLARS: HomePillars = {
  eyebrow: "Our Heart",
  heading: "Worship. Grow. Serve.",
  subtitle: "Three simple rhythms that shape life together at {{church.shortName}}.",
  items: [
    { title: "Worship Together", body: "Joining hearts and voices in worship every week." },
    {
      title: "Grow in Community",
      body: "Classes and small groups to grow in faith together.",
    },
    {
      title: "Serve Our Community",
      body: "Local mission, global outreach, and care for our neighbors in need.",
    },
  ],
};

export const DEFAULT_HOME_SERVICES: HomeServices = {
  eyebrow: "Our Services",
  heading: "Worship with us each week",
  body: "Our current service times are listed here and in the footer of every page. Come a few minutes early to say hello — we'd love to meet you.",
  features: [
    {
      title: "All are welcome",
      body: "Whoever you are and wherever you're from, there's a seat for you.",
    },
    {
      title: "Come as you are",
      body: "Casual to Sunday best — wear what's comfortable.",
    },
  ],
};

export const DEFAULT_HOME_CTA: HomeCta = {
  title: "Come worship with us",
  titleAccent: "this week.",
  body: "Whether you've been in church your whole life or haven't stepped inside one in years — there's a seat saved for you. Come as you are, bring the kids, and experience a warm welcome. We'd be honored to worship alongside you.",
};

export const DEFAULT_ABOUT_MISSION: TitleBody = {
  title: "Our Mission",
  body: "To know Christ and to make Him known — through joyful worship, deep community, and generous service to our neighbors.",
};

export const DEFAULT_ABOUT_BELIEFS: TitleBody[] = [
  {
    title: "Scripture",
    body: "We hold the Bible as God's living Word, the foundation for faith and life.",
  },
  {
    title: "Grace",
    body: "We believe in God's amazing grace — freely given, and powerful to transform every life.",
  },
  { title: "Community", body: "Following Christ is a journey we walk together, not alone." },
  { title: "Mission", body: "Called to make disciples and transform our community and world." },
];

export const DEFAULT_VISIT_FAQ: FaqItem[] = [
  {
    question: "When are your services?",
    answer:
      "Our weekly service times are listed on this page and on our home page. Come a few minutes early to say hello and get oriented.",
  },
  {
    question: "What should I wear?",
    answer:
      "Come as you are. You'll see everything from casual to Sunday best — wear whatever is comfortable for you.",
  },
  {
    question: "Where do I park, and which entrance do I use?",
    answer:
      "Parking is available on site. If you have questions about accessibility or entrances before you visit, contact the church office — we're glad to help.",
  },
  {
    question: "Do you have anything for children?",
    answer:
      "Yes — children are welcome. Ask a greeter when you arrive and we'll help you find the right place for your family.",
  },
  {
    question: "I'm planning to visit — can I let you know in advance?",
    answer:
      "Absolutely. Fill out the Connect Card on this page and we'll have a warm welcome waiting for you.",
  },
];

/** No default parking/entrance directions — false directions are worse than none. */
export const DEFAULT_VISIT_PARKING: VisitParking = { imageUrl: "", items: [] };

/**
 * Default `PageHero` copy per public page. The editor shows these as
 * placeholders; pages render them (template-resolved) until overridden.
 */
export const PAGE_HERO_DEFAULTS: Record<string, PageHeroCopy> = {
  about: {
    eyebrow: "Our Story",
    title: "A community rooted in grace",
    subtitle:
      "{{church.shortName}} is a spiritual home in our community — gathering to worship, serve, and love our neighbors.",
  },
  visit: {
    eyebrow: "First Time?",
    title: "We can't wait to meet you",
    subtitle:
      "Whatever brings you to {{church.shortName}}, you'll find a warm welcome and a place at the table.",
  },
  events: {
    eyebrow: "Calendar",
    title: "Upcoming Events",
    subtitle: "Worship, classes, ministries, missions, and ways to serve — all in one place.",
  },
  sermons: {
    eyebrow: "Watch & Listen",
    title: "Sermon Library",
    subtitle: "Catch up on recent messages or explore our archive by series and speaker.",
  },
  ministries: {
    eyebrow: "Grow Together",
    title: "Ministries",
    subtitle: "Ongoing opportunities to deepen faith, build friendships, and serve in community.",
  },
  missions: {
    eyebrow: "Outreach",
    title: "Missions: Love in Action",
    subtitle:
      "From our neighbors in {{church.location}} to partners across the world — we go where God leads.",
  },
  "sunday-school": {
    eyebrow: "Grow in Faith",
    title: "Sunday School",
    subtitle: "Classes for every age and stage. Join us to learn, discuss, and grow together.",
  },
  contact: {
    eyebrow: "Get in Touch",
    title: "We'd love to hear from you",
    subtitle: "",
  },
  give: {
    eyebrow: "Tithes & Offerings",
    title: "Give with a grateful heart",
    subtitle: "Every gift fuels worship, discipleship, missions, and care for our community.",
  },
  serve: {
    eyebrow: "Get Involved",
    title: "Serve",
    subtitle: "Find an opportunity to use your time and gifts to serve our church and community.",
  },
  facilities: {
    eyebrow: "Rentals",
    title: "Use our facilities for your event",
    subtitle:
      "Browse availability and submit a rental request. Our church office will follow up with confirmation and details.",
  },
  retreats: {
    eyebrow: "Retreats",
    title: "Time away with God",
    subtitle:
      "Set apart days to rest, grow, and connect — for women, men, students, and the whole church.",
  },
};

/** Human labels for the page-heading editor. */
export const PAGE_HERO_LABELS: Record<string, string> = {
  about: "About Us",
  visit: "Plan Your Visit",
  events: "Events",
  sermons: "Sermons",
  ministries: "Ministries",
  missions: "Missions",
  "sunday-school": "Sunday School",
  contact: "Contact",
  give: "Give",
  serve: "Serve",
  facilities: "Facilities",
  retreats: "Retreats",
};

/* -------------------------------- parsing ------------------------------- */

type Raw = Record<string, string | null | undefined>;

function parseJson(raw: string | null | undefined): unknown {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const str = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Parse a JSON array of `{title, body}` rows, dropping malformed entries. */
export function parseTitleBodyList(raw: string | null | undefined): TitleBody[] | null {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return null;
  const out: TitleBody[] = [];
  for (const item of parsed) {
    const rec = asRecord(item);
    if (!rec) continue;
    const title = str(rec.title, "").trim();
    const body = str(rec.body, "").trim();
    if (title || body) out.push({ title, body });
  }
  return out;
}

export function parseFaq(raw: string | null | undefined): FaqItem[] | null {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return null;
  const out: FaqItem[] = [];
  for (const item of parsed) {
    const rec = asRecord(item);
    if (!rec) continue;
    const question = str(rec.question, "").trim();
    const answer = str(rec.answer, "").trim();
    if (question && answer) out.push({ question, answer });
  }
  return out;
}

function parseHomeHero(raw: string | null | undefined): HomeHero {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_HOME_HERO;
  if (!rec) return d;
  return {
    titleLine1: str(rec.titleLine1, d.titleLine1),
    titleLine2: str(rec.titleLine2, d.titleLine2),
    subtitle: str(rec.subtitle, d.subtitle),
  };
}

function parseHomeSections(raw: string | null | undefined): HomeSections {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_HOME_SECTIONS;
  if (!rec) return d;
  return {
    pillars: bool(rec.pillars, d.pillars),
    services: bool(rec.services, d.services),
    livestream: bool(rec.livestream, d.livestream),
    events: bool(rec.events, d.events),
    facebook: bool(rec.facebook, d.facebook),
    cta: bool(rec.cta, d.cta),
  };
}

function parseHomePillars(raw: string | null | undefined): HomePillars {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_HOME_PILLARS;
  if (!rec) return d;
  const items = parseTitleBodyList(JSON.stringify(rec.items ?? null));
  return {
    eyebrow: str(rec.eyebrow, d.eyebrow),
    heading: str(rec.heading, d.heading),
    subtitle: str(rec.subtitle, d.subtitle),
    items: items && items.length > 0 ? items : d.items,
  };
}

function parseHomeServices(raw: string | null | undefined): HomeServices {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_HOME_SERVICES;
  if (!rec) return d;
  const features = parseTitleBodyList(JSON.stringify(rec.features ?? null));
  return {
    eyebrow: str(rec.eyebrow, d.eyebrow),
    heading: str(rec.heading, d.heading),
    body: str(rec.body, d.body),
    features: features && features.length > 0 ? features : d.features,
  };
}

function parseHomeCta(raw: string | null | undefined): HomeCta {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_HOME_CTA;
  if (!rec) return d;
  return {
    title: str(rec.title, d.title),
    titleAccent: str(rec.titleAccent, d.titleAccent),
    body: str(rec.body, d.body),
  };
}

function parsePageHeroes(raw: string | null | undefined): Record<string, Partial<PageHeroCopy>> {
  const rec = asRecord(parseJson(raw));
  if (!rec) return {};
  const out: Record<string, Partial<PageHeroCopy>> = {};
  for (const [page, value] of Object.entries(rec)) {
    const v = asRecord(value);
    if (!v) continue;
    const entry: Partial<PageHeroCopy> = {};
    if (typeof v.eyebrow === "string" && v.eyebrow.trim()) entry.eyebrow = v.eyebrow;
    if (typeof v.title === "string" && v.title.trim()) entry.title = v.title;
    if (typeof v.subtitle === "string" && v.subtitle.trim()) entry.subtitle = v.subtitle;
    if (Object.keys(entry).length > 0) out[page] = entry;
  }
  return out;
}

function parseAboutMission(raw: string | null | undefined): TitleBody {
  const rec = asRecord(parseJson(raw));
  const d = DEFAULT_ABOUT_MISSION;
  if (!rec) return d;
  return { title: str(rec.title, d.title), body: str(rec.body, d.body) };
}

function parseVisitParking(raw: string | null | undefined): VisitParking {
  const rec = asRecord(parseJson(raw));
  if (!rec) return DEFAULT_VISIT_PARKING;
  const items = parseTitleBodyList(JSON.stringify(rec.items ?? null)) ?? [];
  return { imageUrl: str(rec.imageUrl, "").trim(), items };
}

/* ---------------------------- hero resolution --------------------------- */

export const MIN_HERO_INTERVAL_SECONDS = 5;

/**
 * Hero rotation interval. Preferred source is the plain
 * `site.hero_interval_seconds` value (clamped to ≥5s so a typo can't produce a
 * flashing hero); older installs fall back to the legacy count/period pair.
 */
export function resolveHeroIntervalMs(raw: Raw): number {
  const secs = Number(raw[SITE_CONTENT_KEYS.heroIntervalSeconds]);
  if (Number.isFinite(secs) && secs > 0) {
    return Math.max(MIN_HERO_INTERVAL_SECONDS, Math.floor(secs)) * 1000;
  }
  const count = Number(raw[HERO_KEYS.count] ?? "1");
  const period = raw[HERO_KEYS.period];
  const ms = legacyIntervalMs(
    Number.isFinite(count) && count > 0 ? count : 1,
    isValidPeriod(period) ? period : "minute",
  );
  return Math.max(MIN_HERO_INTERVAL_SECONDS * 1000, ms);
}

/**
 * The enabled hero image URLs, in rotation order. The `default` sentinel is
 * passed through — the homepage swaps it for the bundled default photo.
 */
export function resolveHeroImages(raw: Raw): string[] {
  const parsed: HeroImage[] = parseImages(raw[HERO_KEYS.images]);
  if (parsed.length > 0) {
    const enabled = parsed.filter((i) => i.enabled).map((i) => i.url);
    return enabled.length > 0 ? enabled : [DEFAULT_HERO_SENTINEL];
  }
  const legacy = raw[HERO_KEYS.legacy];
  return legacy && legacy.trim() ? [legacy.trim()] : [DEFAULT_HERO_SENTINEL];
}

/* ------------------------------- resolution ----------------------------- */

/** Merge runtime `site.*` content settings over the generic defaults. */
export function resolveSiteContent(raw: Raw = {}): SiteContent {
  return {
    homeHero: parseHomeHero(raw[SITE_CONTENT_KEYS.homeHero]),
    homeSections: parseHomeSections(raw[SITE_CONTENT_KEYS.homeSections]),
    homePillars: parseHomePillars(raw[SITE_CONTENT_KEYS.homePillars]),
    homeServices: parseHomeServices(raw[SITE_CONTENT_KEYS.homeServices]),
    homeCta: parseHomeCta(raw[SITE_CONTENT_KEYS.homeCta]),
    pageHeroes: parsePageHeroes(raw[SITE_CONTENT_KEYS.pageHeroes]),
    aboutMission: parseAboutMission(raw[SITE_CONTENT_KEYS.aboutMission]),
    aboutBeliefs: parseTitleBodyList(raw[SITE_CONTENT_KEYS.aboutBeliefs]) ?? DEFAULT_ABOUT_BELIEFS,
    visitFaq: parseFaq(raw[SITE_CONTENT_KEYS.visitFaq]) ?? DEFAULT_VISIT_FAQ,
    visitParking: parseVisitParking(raw[SITE_CONTENT_KEYS.visitParking]),
    hero: { images: resolveHeroImages(raw), intervalMs: resolveHeroIntervalMs(raw) },
    legalEffectiveDate: (raw[SITE_CONTENT_KEYS.legalEffectiveDate] ?? "").trim(),
  };
}

/* ----------------------------- service times ---------------------------- */

// Trailing time-ish chunk: "9:00 AM", "10 AM", "6:30 pm", "1st Sunday", "Noon".
const TIME_TAIL =
  /\s+((?:\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?))(?:\s*[–—-]\s*\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)?|noon|\d{1,2}(?:st|nd|rd|th)\s+\w+)\s*$/i;

/**
 * Split free-text service-time lines ("Sunday School · 9:00 AM" or
 * "Worship 10:30 AM") into label/time pairs for structured layouts (homepage
 * hero strip, schedule card). Lines that can't be split keep everything in
 * `label` with an empty `time` — callers render those full-width.
 */
export function parseServiceTimes(lines: string[]): ServiceTimeEntry[] {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const sep = line.lastIndexOf("·");
      if (sep > 0) {
        return { label: line.slice(0, sep).trim(), time: line.slice(sep + 1).trim() };
      }
      const m = line.match(TIME_TAIL);
      if (m && m.index !== undefined && m.index > 0) {
        return { label: line.slice(0, m.index).trim(), time: m[1].trim() };
      }
      return { label: line, time: "" };
    });
}
