// Pure helpers for `npm run setup` (scripts/setup.mjs). No I/O here, so every
// decision the setup makes can be unit tested (scripts/setup/lib.test.mjs).

import { randomBytes } from "node:crypto";

// ---------------------------------------------------------------- .env files

/** Parse KEY=value lines. Later lines win; comments and blanks are ignored. */
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Set keys in an .env text without disturbing anything else: an existing
 * `KEY=` line is rewritten in place (comments and order survive), a missing
 * key is appended. `undefined` values are skipped.
 */
export function mergeEnv(text, updates) {
  const lines = String(text ?? "").split(/\r?\n/);
  const pending = new Map(Object.entries(updates).filter(([, v]) => v !== undefined));
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(lines[i]);
    if (m && pending.has(m[1])) {
      lines[i] = `${m[1]}=${pending.get(m[1])}`;
      pending.delete(m[1]);
    }
  }
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (const [k, v] of pending) lines.push(`${k}=${v}`);
  return lines.join("\n") + "\n";
}

// ------------------------------------------------------------------ secrets

/** Supabase Send Email Hook secret: must be `v1,whsec_<base64>`. */
export function generateHookSecret() {
  return `v1,whsec_${randomBytes(32).toString("base64")}`;
}

export function generateHex(bytes = 32) {
  return randomBytes(bytes).toString("hex");
}

/**
 * A database or temporary password: letters and digits only, so it never
 * needs percent-encoding inside a Postgres connection string.
 */
export function generatePassword(length = 32) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// ------------------------------------------------------------ small parsers

export function slugify(name) {
  return (
    String(name ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
      .replace(/-+$/g, "") || "church"
  );
}

/** "https://abcd.supabase.co" -> "abcd" */
export function projectRefFromUrl(url) {
  const m = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(String(url ?? "").trim());
  return m ? m[1] : null;
}

/** " HTTPS://www.Grace.org/ " -> "grace.org". Returns null when unusable. */
export function normalizeDomain(input) {
  let d = String(input ?? "")
    .trim()
    .toLowerCase();
  if (!d || d === "none" || d === "later" || d === "no") return null;
  d = d.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "");
  d = d.replace(/^www\./, "").replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return null;
  return d;
}

/**
 * The DNS zone a domain lives in, i.e. what the registrar calls "your domain".
 * Naive (last two labels) with the common two-part country suffixes handled.
 */
export function zoneOf(domain) {
  const labels = domain.split(".");
  const twoPart = /^(co|com|org|net|ac|gov|edu)\.[a-z]{2}$/.test(labels.slice(-2).join("."));
  return labels.slice(twoPart ? -3 : -2).join(".");
}

export function isApex(domain) {
  return zoneOf(domain) === domain;
}

/**
 * A record name as the registrar's "Host" field wants it: relative to the
 * zone, `@` for the zone itself. `name` is relative to `domain` (Resend's
 * format), `""`/`@` meaning the domain itself.
 */
export function hostInZone(name, domain) {
  const zone = zoneOf(domain);
  const sub = domain === zone ? "" : domain.slice(0, -(zone.length + 1));
  const rel = name === "@" ? "" : String(name ?? "");
  const parts = [rel, sub].filter(Boolean);
  return parts.length ? parts.join(".") : "@";
}

export function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? ""));
}

export function isValidTimezone(tz) {
  if (!tz || !String(tz).includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------- Node / tooling

export function nodeVersionOk(version, min = "20.19.0") {
  const parse = (v) =>
    String(v)
      .replace(/^v/, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(version);
  const b = parse(min);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

/** One command that installs Node LTS on the person's computer. */
export function nodeInstallHint(platform) {
  if (platform === "darwin") {
    return "Mac: install from https://nodejs.org (the LTS button), or with Homebrew: brew install node";
  }
  if (platform === "win32") {
    return "Windows: install from https://nodejs.org (the LTS button), or in PowerShell: winget install OpenJS.NodeJS.LTS";
  }
  return "Linux: install from https://nodejs.org, or: curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts";
}

// ---------------------------------------------------------------- Supabase

/** Pick the Supabase region nearest the church from its time zone. */
export function regionForTimezone(tz) {
  const t = String(tz ?? "");
  const exact = {
    "America/Los_Angeles": "us-west-1",
    "America/Vancouver": "us-west-1",
    "America/Phoenix": "us-west-1",
    "America/Denver": "us-west-1",
    "America/Boise": "us-west-1",
    "America/Anchorage": "us-west-1",
    "Pacific/Honolulu": "us-west-1",
    "America/Toronto": "ca-central-1",
    "America/Montreal": "ca-central-1",
    "America/Halifax": "ca-central-1",
    "America/Winnipeg": "ca-central-1",
    "America/Edmonton": "ca-central-1",
    "America/Sao_Paulo": "sa-east-1",
    "America/Argentina/Buenos_Aires": "sa-east-1",
    "America/Bogota": "sa-east-1",
    "America/Lima": "sa-east-1",
    "America/Santiago": "sa-east-1",
    "Europe/London": "eu-west-2",
    "Europe/Dublin": "eu-west-1",
    "Europe/Paris": "eu-west-3",
    "Europe/Stockholm": "eu-north-1",
    "Europe/Helsinki": "eu-north-1",
    "Europe/Oslo": "eu-north-1",
    "Europe/Zurich": "eu-central-2",
    "Asia/Tokyo": "ap-northeast-1",
    "Asia/Seoul": "ap-northeast-2",
    "Asia/Hong_Kong": "ap-east-1",
    "Asia/Singapore": "ap-southeast-1",
    "Asia/Manila": "ap-southeast-1",
    "Asia/Jakarta": "ap-southeast-1",
    "Asia/Kolkata": "ap-south-1",
    "Asia/Calcutta": "ap-south-1",
  };
  if (exact[t]) return exact[t];
  if (t.startsWith("Australia/") || t.startsWith("Pacific/Auckland")) return "ap-southeast-2";
  if (t.startsWith("Europe/") || t.startsWith("Africa/")) return "eu-central-1";
  if (t.startsWith("Asia/")) return "ap-southeast-1";
  return "us-east-1";
}

/**
 * From `supabase projects api-keys -o json`, pick the publishable (browser)
 * key and the secret (server) key. Prefers the new sb_publishable_/sb_secret_
 * pair and falls back to the legacy anon/service_role JWTs.
 */
export function pickApiKeys(list) {
  const keys = Array.isArray(list) ? list : [];
  const value = (k) => k?.api_key ?? k?.apiKey ?? k?.key ?? "";
  // Without --reveal the CLI masks secrets (dots or asterisks); a real key is
  // only letters, digits, and _ . - characters.
  const find = (pred) => keys.find((k) => pred(k) && /^[A-Za-z0-9_.-]{20,}$/.test(value(k)));
  const publishable =
    find((k) => k.type === "publishable" || value(k).startsWith("sb_publishable_")) ??
    find((k) => k.name === "anon");
  const secret =
    find((k) => k.type === "secret" || value(k).startsWith("sb_secret_")) ??
    find((k) => k.name === "service_role");
  return { publishable: value(publishable) || null, secret: value(secret) || null };
}

/** Find a project in `supabase projects list -o json` by ref or name. */
export function findProject(list, { ref, name } = {}) {
  const projects = Array.isArray(list) ? list : [];
  const refOf = (p) => p?.ref ?? p?.id ?? p?.project_ref ?? null;
  const match =
    (ref && projects.find((p) => refOf(p) === ref)) ||
    (name && projects.find((p) => p?.name === name)) ||
    null;
  return match
    ? {
        ref: refOf(match),
        name: match.name,
        status: match.status ?? "",
        region: match.region ?? "",
      }
    : null;
}

/**
 * Map the variables the Vercel Marketplace Supabase integration injects onto
 * the names this app reads. Returns only what it could fill.
 */
export function mapIntegrationEnv(pulled) {
  const p = pulled ?? {};
  const first = (...names) => names.map((n) => p[n]).find((v) => v && v.trim()) ?? undefined;
  const url = first("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "VITE_SUPABASE_URL");
  const publishable = first(
    "SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  );
  const secret = first("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");
  const dbUrl = first("POSTGRES_URL_NON_POOLING", "SUPABASE_DB_URL");
  const dbPassword = first("POSTGRES_PASSWORD", "SUPABASE_DB_PASSWORD");
  const out = {};
  if (url) {
    out.SUPABASE_URL = url;
    out.VITE_SUPABASE_URL = url;
  }
  if (publishable) {
    out.SUPABASE_PUBLISHABLE_KEY = publishable;
    out.VITE_SUPABASE_PUBLISHABLE_KEY = publishable;
  }
  if (secret) out.SUPABASE_SERVICE_ROLE_KEY = secret;
  if (dbUrl) out.SUPABASE_DB_URL = dbUrl;
  if (dbPassword) out.SUPABASE_DB_PASSWORD = dbPassword;
  return out;
}

// ------------------------------------------------------------------ Vercel

/** The eight variables that go to Vercel (see .env.example). */
export const VERCEL_ENV_KEYS = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_AUTH_HOOK_SECRET",
  "CRON_SECRET",
  "PUBLIC_SITE_URL",
];

/** PUBLIC_SITE_URL plus the two local-only lines derived from it. */
export function siteUrlLines(siteUrl) {
  const base = String(siteUrl ?? "").replace(/\/+$/, "");
  return {
    PUBLIC_SITE_URL: base,
    // The client bundle renders canonical links and og:url, so it needs the
    // origin too, and only VITE_-prefixed vars reach it (SETUP-02).
    VITE_PUBLIC_SITE_URL: base,
    SUPABASE_AUTH_HOOK_URL: base ? `${base}/api/email/auth/webhook` : "",
    SUPABASE_AUTH_REDIRECT_URLS: base ? `${base}/**` : "",
  };
}

/**
 * Pick the stable production address from `vercel inspect --json` output (or
 * any text): prefer `<project>.vercel.app`, else the shortest *.vercel.app
 * alias that is not the one-off deployment URL itself.
 */
export function pickProductionAlias(text, { project, deploymentHost } = {}) {
  const hosts = [
    ...new Set(String(text ?? "").match(/[a-z0-9][a-z0-9-]*\.vercel\.app/g) ?? []),
  ].filter((h) => h !== deploymentHost);
  if (project && hosts.includes(`${project}.vercel.app`)) return `${project}.vercel.app`;
  hosts.sort((a, b) => a.length - b.length);
  return hosts[0] ?? null;
}

// --------------------------------------------------------------------- DNS

export const VERCEL_APEX_A = "76.76.21.21";
export const VERCEL_CNAME = "cname.vercel-dns.com";
export const VERCEL_NAMESERVERS = ["ns1.vercel-dns.com", "ns2.vercel-dns.com"];

/** The records that point the domain (and www, for an apex) at Vercel. */
export function vercelSiteRecords(domain) {
  if (isApex(domain)) {
    return [
      { purpose: "website", host: "@", type: "A", value: VERCEL_APEX_A },
      { purpose: "website (www)", host: "www", type: "CNAME", value: VERCEL_CNAME },
    ];
  }
  return [{ purpose: "website", host: hostInZone("", domain), type: "CNAME", value: VERCEL_CNAME }];
}

/** Resend's `records` array -> registrar rows. */
export function resendRecords(domain, records) {
  return (Array.isArray(records) ? records : []).map((r) => ({
    purpose: `email (${r.record ?? r.type})`,
    name: r.name ?? "",
    host: hostInZone(r.name ?? "", domain),
    type: r.type,
    value: r.value,
    priority: r.priority,
  }));
}

/** A plain table a person can copy into their registrar, one row per record. */
export function formatRecordTable(rows) {
  const header = ["Type", "Host / Name", "Value", "Priority", "For"];
  const body = rows.map((r) => [
    r.type,
    r.host,
    r.value,
    r.priority === undefined || r.priority === null ? "" : String(r.priority),
    r.purpose ?? "",
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const fmt = (row) =>
    row
      .map((c, i) => c.padEnd(widths[i]))
      .join("  ")
      .trimEnd();
  return [fmt(header), fmt(widths.map((w) => "-".repeat(w))), ...body.map(fmt)].join("\n");
}

/**
 * `vercel dns add` arguments for a record, where `name` is relative to the
 * zone the domain is registered as in Vercel (the zone itself when using
 * Vercel nameservers).
 */
export function vercelDnsAddArgs(zone, row) {
  const name = row.host === "@" ? "@" : row.host;
  const args = ["dns", "add", zone, name, row.type, row.value];
  if (row.type === "MX") args.push(String(row.priority ?? 10));
  return args;
}

// ------------------------------------------------------------------ answers

/** Intake answers the setup needs, with how to ask for each. */
export const ANSWER_FIELDS = [
  {
    key: "church.name",
    required: true,
    ask: "Church name (as it should appear on the site)",
  },
  {
    key: "church.timezone",
    required: true,
    ask: "Time zone, e.g. America/Chicago",
    validate: (v) => (isValidTimezone(v) ? null : "not a time zone like America/Chicago"),
  },
  {
    key: "owner.email",
    required: true,
    ask: "Email address for the owner account (the church's, not an agency's)",
    validate: (v) => (isValidEmail(v) ? null : "not an email address"),
  },
  { key: "church.location", required: false, ask: "City and state, e.g. Tulsa, OK" },
  {
    key: "vercel.project",
    required: false,
    ask: "Only if you used the Deploy with Vercel button: the Vercel project name it created",
    validate: (v) => (/^[a-z0-9][a-z0-9._-]{0,99}$/.test(v) ? null : "not a Vercel project name"),
  },
  {
    key: "domain",
    required: false,
    ask: "Web address to use later, e.g. gracechurch.org (optional; the site goes live on a free .vercel.app address first)",
    validate: (v) => (normalizeDomain(v) ? null : "not a domain like gracechurch.org"),
  },
  {
    key: "dns.mode",
    required: false,
    ask: "registrar (you add a few records) or vercel (you change nameservers once and setup adds every record)",
    validate: (v) => (["registrar", "vercel"].includes(v) ? null : "use registrar or vercel"),
  },
];

/** Returns { missing: [field], invalid: [{field, error}] }. */
export function checkAnswers(answers) {
  const a = answers ?? {};
  const missing = [];
  const invalid = [];
  for (const f of ANSWER_FIELDS) {
    const v = a[f.key];
    if (v === undefined || v === "") {
      if (f.required) missing.push(f);
      continue;
    }
    const err = f.validate?.(v);
    if (err) invalid.push({ field: f, error: err });
  }
  return { missing, invalid };
}

/** Parse `key=value` CLI arguments (values may contain `=`). */
export function parseAnswerArgs(args) {
  const out = {};
  for (const a of args) {
    const eq = a.indexOf("=");
    if (eq <= 0) throw new Error(`Expected key=value, got "${a}"`);
    out[a.slice(0, eq).trim()] = a.slice(eq + 1).trim();
  }
  return out;
}

// ----------------------------------------------------------- Windows quoting

/** Quote one argument for cmd.exe (only used when spawning through a shell). */
export function quoteWinArg(arg) {
  const s = String(arg);
  if (s === "") return '""';
  if (!/[\s"&|<>^()%!,;]/.test(s)) return s;
  return `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"`;
}
