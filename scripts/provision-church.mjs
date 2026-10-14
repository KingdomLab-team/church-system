#!/usr/bin/env node
// Provision (scaffold) a church instance from a JSON definition.
//
// Repo-per-church model: each church gets its own repo + Supabase project +
// Vercel deploy + domain. This script automates the deterministic, in-repo
// parts of standing up a new instance and prints a runbook for the cloud
// steps that need your credentials.
//
// Usage:
//   node scripts/provision-church.mjs <definition.json> [options]
//
// Options:
//   --write-config            Generate src/config/church.config.ts from the definition
//   --env                     Write .env.<slug>.example with the required variables
//   --project-ref <ref>       Write the Supabase project ref into supabase/config.toml
//   --execute-db              Run `supabase db push` (needs supabase CLI + linked/ref project)
//   --execute-deploy          Run `npm run build` then `vercel deploy --prebuilt --prod` (needs vercel auth)
//   -h, --help                Show this help
//
// With no action flags it validates the definition and prints the full runbook.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { basename, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const args = { _: [], flags: new Set(), opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") args.flags.add("help");
    else if (a === "--write-config") args.flags.add("write-config");
    else if (a === "--env") args.flags.add("env");
    else if (a === "--execute-db") args.flags.add("execute-db");
    else if (a === "--execute-deploy") args.flags.add("execute-deploy");
    else if (a === "--project-ref") args.opts.projectRef = argv[++i];
    else if (a === "--tier") args.opts.tier = argv[++i];
    else if (a.startsWith("--")) fail(`Unknown option: ${a}`);
    else args._.push(a);
  }
  return args;
}

function fail(msg) {
  console.error(`\x1b[31m✗ ${msg}\x1b[0m`);
  process.exit(1);
}
function ok(msg) {
  console.log(`\x1b[32m✓\x1b[0m ${msg}`);
}
function step(n, msg) {
  console.log(`\x1b[36m${n})\x1b[0m ${msg}`);
}

const HELP = `Provision a church instance from a JSON definition.

  node scripts/provision-church.mjs <definition.json> [--write-config] [--env]
       [--project-ref <ref>] [--execute-db] [--execute-deploy]

See churches/example.church.json for the definition format.`;

// ---------------------------------------------------------------------------
// Validation — keeps the generated config and downstream deploy honest.
// ---------------------------------------------------------------------------

function validate(def) {
  const errors = [];
  const req = (path, value, type = "string") => {
    if (value === undefined || value === null || value === "") {
      errors.push(`Missing: ${path}`);
    } else if (type === "array" && !Array.isArray(value)) {
      errors.push(`Expected array: ${path}`);
    } else if (type === "object" && typeof value !== "object") {
      errors.push(`Expected object: ${path}`);
    } else if (type === "string" && typeof value !== "string") {
      errors.push(`Expected string: ${path}`);
    }
  };

  req("name", def.name);
  req("shortName", def.shortName);
  req("initials", def.initials);
  req("portalName", def.portalName);
  req("location", def.location);
  req("tagline", def.tagline);
  req("domain", def.domain);

  req("meta", def.meta, "object");
  for (const k of ["title", "description", "ogTitle", "ogDescription", "ogImage"]) {
    req(`meta.${k}`, def.meta?.[k]);
  }
  req("contact", def.contact, "object");
  for (const k of ["phone", "email", "websiteUrl"]) req(`contact.${k}`, def.contact?.[k]);

  req("visitAddress", def.visitAddress, "object");
  req("visitAddress.lines", def.visitAddress?.lines, "array");
  req("serviceTimes", def.serviceTimes, "array");
  req("social", def.social, "object");

  req("theme", def.theme, "object");
  req("theme.roles", def.theme?.roles, "object");
  const isHex = (v) => typeof v === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
  for (const k of ["primary", "secondary", "accent", "background", "header"]) {
    if (!isHex(def.theme?.roles?.[k]))
      errors.push(`theme.roles.${k} must be a hex color like "#1e3a5f"`);
  }
  req("theme.displayFont", def.theme?.displayFont);
  req("theme.bodyFont", def.theme?.bodyFont);
  req("theme.fontsHref", def.theme?.fontsHref);

  req("features", def.features, "object");
  for (const k of [
    "website",
    "crm",
    "giving",
    "sms",
    "email",
    "checkin",
    "facilities",
    "sermons",
    "sermonContent",
    "retreats",
    "missions",
  ]) {
    if (typeof def.features?.[k] !== "boolean") errors.push(`features.${k} must be true/false`);
  }

  if (errors.length) {
    console.error("\x1b[31mDefinition is invalid:\x1b[0m");
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

function generateConfig(def, slug) {
  const header = `// AUTO-GENERATED — do not edit by hand.
// Source: churches/${slug}.church.json
// Regenerate: node scripts/provision-church.mjs churches/${slug}.church.json --write-config
import type { ChurchConfig } from "./church.config.types";

export type { ChurchConfig } from "./church.config.types";
export { buildThemeCss } from "./church.config.types";

export const churchConfig: ChurchConfig = `;
  return `${header}${JSON.stringify(def, null, 2)};\n`;
}

function generateEnv(slug, def) {
  // Same shape as .env.example, with the site URL lines pre-filled from the
  // definition so `supabase config push` has what it needs.
  const site = def.contact?.websiteUrl || (def.domain ? `https://${def.domain}` : "");
  return `# Environment for the "${slug}" church instance.
# Copy to .env (local). The eight variables in the first two blocks also go
# into the Vercel project's Environment Variables (all environments); the
# "local only" block does not. See .env.example for the full notes.

# ===== Vercel + local: build-time (Vite injects these into the client bundle) =====
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=

# ===== Vercel + local: server runtime =====
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
# Must be Supabase's own format: printf 'v1,whsec_%s\\n' "$(openssl rand -base64 32)"
SUPABASE_AUTH_HOOK_SECRET=
# Any long random string.
CRON_SECRET=
PUBLIC_SITE_URL=${site}

# ===== Local only: read by \`npx supabase config push\` and \`npm run backup\` =====
SUPABASE_AUTH_HOOK_URL=${site ? `${site}/api/email/auth/webhook` : ""}
SUPABASE_AUTH_REDIRECT_URLS=${site ? `${site}/**` : ""}
SUPABASE_DB_URL=

# Per-church keys (Resend email, Twilio SMS, Stripe, YouTube, and the LLM/AI
# assistant) are NOT set here: the church enters them in
# Admin → Settings → Integrations and they live in the app_settings table.
`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
if (args.flags.has("help") || args._.length === 0) {
  console.log(HELP);
  process.exit(args._.length === 0 ? 1 : 0);
}

const defPath = resolve(args._[0]);
if (!existsSync(defPath)) fail(`Definition not found: ${defPath}`);

let def;
try {
  def = JSON.parse(readFileSync(defPath, "utf8"));
} catch (e) {
  fail(`Could not parse JSON: ${e.message}`);
}

validate(def);
const slug = basename(defPath)
  .replace(/\.church\.json$/, "")
  .replace(/\.json$/, "");
ok(`Definition valid: ${def.name} (${slug})`);

// Tier presets mirror FEATURE_PRESETS in src/config/church.config.types.ts.
// `website` = public site only (CRM off); `full` = everything on.
const FEATURE_PRESETS = {
  website: {
    website: true,
    crm: false,
    giving: false,
    sms: false,
    email: false,
    checkin: false,
    facilities: false,
    sermons: true,
    sermonContent: false,
    retreats: true,
    missions: true,
  },
  full: {
    website: true,
    crm: true,
    giving: true,
    sms: true,
    email: true,
    checkin: true,
    facilities: true,
    sermons: true,
    sermonContent: true,
    retreats: true,
    missions: true,
  },
};
if (args.opts.tier) {
  const preset = FEATURE_PRESETS[args.opts.tier];
  if (!preset) fail(`Unknown --tier "${args.opts.tier}" (use: website | full)`);
  def.features = preset;
  ok(`Applied "${args.opts.tier}" tier feature flags`);
}

if (args.opts.projectRef) {
  // Only the project_id line changes; the [auth] settings the template manages
  // (site URL, redirect list, email hook) must survive.
  const tomlPath = resolve(ROOT, "supabase/config.toml");
  const current = existsSync(tomlPath) ? readFileSync(tomlPath, "utf8") : "";
  const line = `project_id = "${args.opts.projectRef}"`;
  const next = /^project_id\s*=.*$/m.test(current)
    ? current.replace(/^project_id\s*=.*$/m, line)
    : `${line}\n${current}`;
  writeFileSync(tomlPath, next);
  ok(`Wrote supabase/config.toml → ${line}`);
}

if (args.flags.has("write-config")) {
  const out = resolve(ROOT, "src/config/church.config.ts");
  writeFileSync(out, generateConfig(def, slug));
  ok(`Wrote src/config/church.config.ts`);
}

if (args.flags.has("env")) {
  const out = resolve(ROOT, `.env.${slug}.example`);
  writeFileSync(out, generateEnv(slug, def));
  ok(`Wrote .env.${slug}.example`);
}

if (args.flags.has("execute-db")) {
  console.log("\nRunning: supabase db push");
  execSync("supabase db push", { cwd: ROOT, stdio: "inherit" });
  ok("Migrations applied");
}

if (args.flags.has("execute-deploy")) {
  console.log("\nRunning: npm run build && vercel deploy --prebuilt --prod");
  execSync("npm run build", { cwd: ROOT, stdio: "inherit" });
  execSync("vercel deploy --prebuilt --prod", { cwd: ROOT, stdio: "inherit" });
  ok("Deployed");
}

// Always print the runbook for the cloud steps.
const didWork = ["write-config", "env", "execute-db", "execute-deploy"].some((f) =>
  args.flags.has(f),
);
console.log(`\n\x1b[1mRunbook to finish provisioning "${def.name}":\x1b[0m`);
step(
  1,
  "Create a new Supabase project; copy its URL, anon (publishable) key, service role key, and project ref.",
);
step(
  2,
  `Set the project ref:   node scripts/provision-church.mjs ${args._[0]} --project-ref <ref>`,
);
step(
  3,
  "Link + apply schema:   supabase link --project-ref <ref>  &&  supabase db push   (or pass --execute-db)",
);
step(4, "Seed starter content:  supabase db query --linked --file supabase/seed.sql");
step(
  5,
  `Generate the brand:    node scripts/provision-church.mjs ${args._[0]} --write-config [--tier website|full]`,
);
step(
  6,
  `Fill env values:       node scripts/provision-church.mjs ${args._[0]} --env  → edit .env.${slug}.example → .env`,
);
step(
  7,
  "Vercel env vars:       add VITE_*, SUPABASE_*, SUPABASE_AUTH_HOOK_SECRET, CRON_SECRET and PUBLIC_SITE_URL in the Vercel project (vercel env add … / dashboard).",
);
step(
  8,
  "Deploy:                vercel link  then  npm run build && vercel deploy --prebuilt --prod   (or pass --execute-deploy). Git push also auto-deploys.",
);
step(
  9,
  `Custom domain:         vercel domains add ${def.domain}  (or add it in the Vercel dashboard), then point DNS.`,
);
step(
  10,
  "Auth site URL + hook:  npx supabase config diff && npx supabase config push --yes  (reads PUBLIC_SITE_URL, SUPABASE_AUTH_HOOK_URL, SUPABASE_AUTH_REDIRECT_URLS, SUPABASE_AUTH_HOOK_SECRET from .env).",
);
step(
  11,
  "Email queue worker:    curl -X POST https://<domain>/api/email/worker/install -H 'Authorization: Bearer <service role key>'  (the site schedules its own pg_cron job; also happens when the owner claims the install).",
);
step(
  12,
  "Church keys:           in Admin → Settings → Integrations, enter Resend (email), Twilio (SMS), Stripe, YouTube, and the LLM/AI key.",
);
step(
  13,
  'First owner:           set OWNER_CLAIM_CODE (12+ random characters) in the hosting environment and redeploy, then visit /onboarding on the new site, sign up, enter the code and click "Claim owner access" (works only while no owner exists), then fill in the church details. Hand ownership to the church later via Admin → Settings → Roles → "Make owner".',
);
if (!didWork) console.log("\n(Re-run with --write-config and/or --env to scaffold files.)");
