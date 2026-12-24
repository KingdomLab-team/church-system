#!/usr/bin/env node
// `npm run setup`: stand up a new church install, resumably.
//
// Does every predictable step of agents/setup-runbook.md itself (Supabase
// project, .env, migrations, Vercel env vars, deploy, auth config, owner
// account, email worker, domain switch) and stops with a clear "NEEDS YOU"
// message at the few steps only a person can do (signing in to Supabase and
// Vercel, pasting a Resend key, adding DNS records). Run it again after each
// one; it picks up where it stopped. Progress lives in .setup/state.json
// (gitignored, no secrets); secrets live only in .env.
//
//   npm run setup                          run or resume
//   npm run setup -- status                show the checklist
//   npm run setup -- answer key=value ...  record intake answers
//   npm run setup -- done <step>           confirm a step a person did by hand
//   npm run setup -- redo <step>           run a finished step again
//
// Exit codes (for AI assistants driving it): 0 finished, 2 needs a person,
// 3 waiting on something external (DNS), 1 error. The last line is always
// `SETUP_RESULT=<finished|needs-person|waiting|error> step=<id>`.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolveMx, resolveTxt } from "node:dns/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANSWER_FIELDS,
  VERCEL_ENV_KEYS,
  VERCEL_NAMESERVERS,
  checkAnswers,
  findProject,
  formatRecordTable,
  generateHex,
  generateHookSecret,
  generatePassword,
  isApex,
  mapIntegrationEnv,
  mergeEnv,
  nodeInstallHint,
  nodeVersionOk,
  normalizeDomain,
  parseAnswerArgs,
  parseEnv,
  pickApiKeys,
  pickProductionAlias,
  projectRefFromUrl,
  quoteWinArg,
  regionForTimezone,
  resendRecords,
  siteUrlLines,
  slugify,
  vercelDnsAddArgs,
  vercelSiteRecords,
  zoneOf,
} from "./setup/lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_DIR = resolve(ROOT, ".setup");
const STATE_FILE = resolve(STATE_DIR, "state.json");
const ENV_FILE = resolve(ROOT, ".env");
const OWNER_PASSWORD_FILE = resolve(STATE_DIR, "owner-temporary-password.txt");
const IS_WIN = process.platform === "win32";

// ------------------------------------------------------------------ output

const color = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = color(32);
const cyan = color(36);
const yellow = color(33);
const red = color(31);
const bold = color(1);
const log = {
  step: (m) => console.log(`\n${bold(cyan("▸"))} ${bold(m)}`),
  ok: (m) => console.log(`  ${green("✓")} ${m}`),
  info: (m) => console.log(`  ${cyan("›")} ${m}`),
  warn: (m) => console.log(`  ${yellow("!")} ${m}`),
};

/** A step that only a person can finish. Stops the run with exit code 2. */
class NeedsPerson extends Error {
  constructor(title, lines, { canConfirm = false } = {}) {
    super(title);
    this.lines = lines;
    this.canConfirm = canConfirm;
  }
}

/** Waiting on something outside anyone's control (DNS). Exit code 3. */
class Waiting extends Error {
  constructor(title, lines = []) {
    super(title);
    this.lines = lines;
  }
}

// ------------------------------------------------------------ state + .env

function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { answers: {}, done: {} };
  }
}

function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
}

function readEnv() {
  return existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
}

function writeEnv(updates) {
  const before = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  writeFileSync(ENV_FILE, mergeEnv(before, updates), { mode: 0o600 });
}

// ------------------------------------------------------------------ processes

/**
 * Run a command. Output is captured (and returned) unless `inherit` is set,
 * in which case the person sees it live. `input` goes to stdin, which is how
 * secrets reach CLIs without appearing in the process list.
 */
function run(bin, args, { input, inherit = false, env } = {}) {
  const opts = {
    cwd: ROOT,
    encoding: "utf8",
    input,
    env: { ...process.env, ...env },
    stdio: inherit ? [input === undefined ? "inherit" : "pipe", "inherit", "inherit"] : "pipe",
    maxBuffer: 64 * 1024 * 1024,
  };
  const r = IS_WIN
    ? spawnSync([bin, ...args].map(quoteWinArg).join(" "), { ...opts, shell: true })
    : spawnSync(bin, args, opts);
  if (r.error && r.error.code === "ENOENT") {
    return { code: 127, stdout: "", stderr: `${bin} not found` };
  }
  return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const npx = IS_WIN ? "npx.cmd" : "npx";

function supabase(args, opts = {}) {
  // Hand the CLI the .env values so config.toml's env(...) references resolve
  // the same way whether or not it loads .env itself.
  return run(npx, ["--yes", "supabase", ...args], { ...opts, env: { ...readEnv(), ...opts.env } });
}

function vercel(args, opts = {}) {
  return run(npx, ["--yes", "vercel", ...args], opts);
}

function must(result, what) {
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout || "").trim().split("\n").slice(-8).join("\n");
    throw new Error(`${what} failed:\n${detail}`);
  }
  return result;
}

function parseJson(text) {
  const s = String(text ?? "").trim();
  const start = s.search(/[[{]/);
  if (start < 0) return null;
  try {
    return JSON.parse(s.slice(start));
  } catch {
    return null;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --------------------------------------------------------------- HTTP helpers

async function http(url, { method = "GET", headers = {}, body, timeoutMs = 20000 } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, ok: res.ok, json, text };
}

function serviceHeaders(env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return { apikey: key, Authorization: `Bearer ${key}` };
}

/**
 * Emails of every account holding the owner (superadmin) role, read with the
 * service-role key. Null when the lookup itself fails, so a caller can tell
 * "could not check" from "nobody".
 *
 * SEC-05: "an owner exists" is not the same as "OUR owner exists". The owner
 * role goes to whoever claims it first, and the site is live before this
 * script's owner step runs, so a stranger who found the new address in that
 * window would otherwise be reported as a successful setup.
 */
async function ownerEmails(env) {
  const roles = await http(
    `${env.SUPABASE_URL}/rest/v1/user_roles?select=user_id&role=eq.superadmin`,
    {
      headers: serviceHeaders(env),
    },
  );
  if (!roles.ok || !Array.isArray(roles.json)) return null;
  const emails = [];
  for (const { user_id } of roles.json) {
    const u = await http(`${env.SUPABASE_URL}/auth/v1/admin/users/${user_id}`, {
      headers: serviceHeaders(env),
    });
    if (!u.ok) return null;
    emails.push(String(u.json?.email ?? "").toLowerCase());
  }
  return emails;
}

/** Throws unless the install's owner is exactly the email setup was given. */
async function assertExpectedOwner(env, expectedEmail) {
  const emails = await ownerEmails(env);
  if (!emails) throw new Error("Could not read who owns this install (service-role lookup failed)");
  const expected = String(expectedEmail ?? "").toLowerCase();
  const strangers = emails.filter((e) => e !== expected);
  if (!emails.includes(expected) || strangers.length) {
    throw new Error(
      [
        `This install's owner is not ${expectedEmail}.`,
        `Owner role held by: ${emails.join(", ") || "(nobody)"}.`,
        "Someone may have claimed the site before setup did. Do not invite anyone yet.",
        "In the Supabase SQL editor, remove the role from the wrong account:",
        "  DELETE FROM public.user_roles WHERE role IN ('superadmin','admin')",
        "    AND user_id = (SELECT id FROM auth.users WHERE email = '<their email>');",
        "then run: npm run setup",
      ].join("\n"),
    );
  }
}

async function rpc(env, fn, { key, token, body = {} } = {}) {
  const apikey = key ?? env.SUPABASE_PUBLISHABLE_KEY;
  return http(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey, Authorization: `Bearer ${token ?? apikey}` },
    body,
  });
}

async function upsertSettings(env, rows) {
  const r = await http(`${env.SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, {
    method: "POST",
    headers: { ...serviceHeaders(env), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: rows.map(([key, value]) => ({ key, value: String(value) })),
  });
  if (!r.ok) throw new Error(`Saving settings failed (HTTP ${r.status}): ${r.text.slice(0, 300)}`);
}

async function resend(env, path, { method = "GET", body } = {}) {
  return http(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
    body,
  });
}

// ------------------------------------------------------------------- Vercel

function vercelProject() {
  try {
    return JSON.parse(readFileSync(resolve(ROOT, ".vercel", "project.json"), "utf8"));
  } catch {
    return null;
  }
}

/** Pull one Vercel environment's variables, then delete the file. */
function pullVercelEnv(environment) {
  mkdirSync(STATE_DIR, { recursive: true });
  const file = resolve(STATE_DIR, `vercel-${environment}.env`);
  try {
    const r = vercel(["env", "pull", file, "--environment", environment, "--yes"]);
    if (r.code !== 0 || !existsSync(file)) return {};
    return parseEnv(readFileSync(file, "utf8"));
  } finally {
    rmSync(file, { force: true });
  }
}

function setVercelEnv(name, value, targets = ["production", "preview", "development"]) {
  for (const target of targets) {
    must(
      vercel(["env", "add", name, target, "--force", "--yes"], { input: value }),
      `Setting ${name} for ${target} in Vercel`,
    );
  }
}

/**
 * Deploy the local build to production. `fresh` rebuilds first; otherwise
 * the existing .vercel/output is reused, which is enough when only a runtime
 * variable (PUBLIC_SITE_URL) changed. Returns the one-off deployment URL and,
 * when the CLI printed it, the production alias.
 */
function deployPrebuilt(state, { fresh = false } = {}) {
  if (fresh || !existsSync(resolve(ROOT, ".vercel", "output", "config.json"))) {
    log.info("Building the site (a few minutes)...");
    must(run(IS_WIN ? "npm.cmd" : "npm", ["run", "build"], { inherit: true }), "npm run build");
  }
  log.info("Deploying to Vercel...");
  const r = must(vercel(["deploy", "--prebuilt", "--prod", "--yes"]), "vercel deploy");
  const vercelUrl = /https:\/\/[a-z0-9.-]+\.vercel\.app/;
  // stdout is just the deployment URL; progress (and "Aliased: ...") goes to stderr.
  const deploymentUrl = (r.stdout.match(vercelUrl) ?? r.stderr.match(vercelUrl) ?? [])[0];
  if (!deploymentUrl) throw new Error("vercel deploy did not print a deployment URL");
  const aliased = /Aliased:\s*https:\/\/([a-z0-9.-]+\.vercel\.app)/.exec(r.stderr)?.[1] ?? null;
  state.lastDeployment = deploymentUrl;
  return { deploymentUrl, aliased };
}

async function waitForSite(siteUrl, { tries = 30, delayMs = 5000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await http(`${siteUrl}/api/version`, { timeoutMs: 10000 });
      if (r.ok && r.json?.template_version !== undefined) return r.json;
    } catch {
      /* not up yet */
    }
    await sleep(delayMs);
  }
  return null;
}

// -------------------------------------------------------------- the steps

/** Where the site should say it lives right now. */
function desiredSiteUrl(state) {
  const domain = normalizeDomain(state.answers.domain);
  if (domain && state.domainLive) return `https://${domain}`;
  return state.vercelUrl ?? "";
}

function supabaseRef(state, env = readEnv()) {
  return state.supabaseRef ?? projectRefFromUrl(env.SUPABASE_URL);
}

const hasDomain = (ctx) => Boolean(normalizeDomain(ctx.state.answers.domain));

const STEPS = [
  {
    id: "preflight",
    title: "Check this computer has what it needs",
    async run() {
      if (!nodeVersionOk(process.version)) {
        throw new NeedsPerson("Node.js is too old", [
          `This computer has Node ${process.version}; the platform needs 20.19 or newer.`,
          nodeInstallHint(process.platform),
          "Then close and reopen the terminal and run: npm run setup",
        ]);
      }
      if (run("git", ["--version"]).code !== 0) {
        throw new NeedsPerson("Git is not installed", [
          process.platform === "darwin"
            ? "Mac: run  xcode-select --install  (or install from https://git-scm.com)"
            : process.platform === "win32"
              ? "Windows: winget install Git.Git  (or install from https://git-scm.com)"
              : "Install git with your package manager, e.g. sudo apt install git",
          "Then run: npm run setup",
        ]);
      }
      if (!existsSync(resolve(ROOT, "node_modules"))) {
        log.info("Installing the project's packages (a minute or two)...");
        must(run(IS_WIN ? "npm.cmd" : "npm", ["ci"], { inherit: true }), "npm ci");
      }
      if (!existsSync(ENV_FILE)) {
        writeFileSync(ENV_FILE, readFileSync(resolve(ROOT, ".env.example"), "utf8"), {
          mode: 0o600,
        });
        log.ok("Created .env from .env.example");
      }
      const origin = run("git", ["remote", "get-url", "origin"]).stdout.trim();
      if (!origin) log.warn("No GitHub remote yet. Fine for now; see the close-out list.");
      else if (/kingdomlab-team\/church-system(\.git)?$/i.test(origin)) {
        log.warn(
          "origin points at the template itself, not the church's own copy. Fork it (or use " +
            "the template) on GitHub and point origin there before connecting Vercel to Git.",
        );
      }
      log.ok(`Node ${process.version}, git, packages, .env`);
    },
  },
  {
    id: "answers",
    title: "Intake answers",
    isDone: (ctx) => {
      const { missing, invalid } = checkAnswers(ctx.state.answers);
      return missing.length === 0 && invalid.length === 0;
    },
    async run(ctx) {
      const { missing, invalid } = checkAnswers(ctx.state.answers);
      if (missing.length || invalid.length) {
        const optional = ANSWER_FIELDS.filter(
          (f) => !f.required && ctx.state.answers[f.key] === undefined,
        );
        throw new NeedsPerson("A few questions first", [
          "Ask the person these, all at once:",
          ...missing.map((f) => `  - ${f.ask}`),
          ...invalid.map((i) => `  - ${i.field.ask} (the answer given is ${i.error})`),
          ...(optional.length ? ["Optional, can be answered now or later:"] : []),
          ...optional.map((f) => `  - ${f.ask}`),
          "Then record the answers, for example:",
          '  npm run setup -- answer church.name="Grace Church" church.timezone=America/Chicago owner.email=pastor@gracechurch.org',
          "and run: npm run setup",
        ]);
      }
    },
  },
  {
    id: "vercel-login",
    title: "Sign in to Vercel",
    async run(ctx) {
      const r = vercel(["whoami"]);
      if (r.code !== 0) {
        throw new NeedsPerson("Sign in to Vercel", [
          "Run this and approve the sign-in in the browser window it opens:",
          "  npx vercel login",
          "(No Vercel account yet? Create a free one at https://vercel.com/signup first,",
          "using the church's email address.)",
          "Then run: npm run setup",
        ]);
      }
      ctx.state.vercelUser = r.stdout.trim().split("\n").pop();
      log.ok(`Signed in to Vercel as ${ctx.state.vercelUser}`);
    },
  },
  {
    id: "vercel-project",
    title: "Connect this folder to a Vercel project",
    async run(ctx) {
      let project = vercelProject();
      if (!project) {
        const name =
          ctx.state.answers["vercel.project"] || slugify(ctx.state.answers["church.name"]);
        must(vercel(["link", "--yes", "--project", name]), "vercel link");
        project = vercelProject();
        if (!project) throw new Error("vercel link did not create .vercel/project.json");
        ctx.state.vercelProjectName = project.projectName ?? name;
      } else {
        ctx.state.vercelProjectName ??=
          project.projectName ?? slugify(ctx.state.answers["church.name"]);
      }
      log.ok(`Vercel project: ${ctx.state.vercelProjectName}`);
    },
  },
  {
    id: "supabase-login",
    title: "Sign in to Supabase",
    async run(ctx) {
      const r = supabase(["projects", "list", "-o", "json"]);
      if (r.code !== 0) {
        throw new NeedsPerson("Sign in to Supabase", [
          "Run this and approve the sign-in in the browser window it opens:",
          "  npx supabase login",
          "(No Supabase account yet? Create a free one at https://supabase.com/dashboard/sign-up",
          "using the church's email address. If the database was created through Vercel's",
          "Deploy button, open it once from Vercel → Storage → Open in Supabase instead.)",
          "Then run: npm run setup",
        ]);
      }
      ctx.projects = parseJson(r.stdout) ?? [];
      log.ok("Signed in to Supabase");
    },
  },
  {
    id: "supabase-project",
    title: "Create (or find) the database",
    async run(ctx) {
      const { state } = ctx;
      let env = readEnv();

      // 1. The Vercel Deploy button with the Supabase integration already made one.
      if (!env.SUPABASE_URL) {
        const mapped = mapIntegrationEnv(pullVercelEnv("production"));
        if (mapped.SUPABASE_URL) {
          writeEnv(mapped);
          state.supabaseSource = "vercel-integration";
          log.ok("Using the Supabase database the Vercel integration created");
          env = readEnv();
        }
      }

      const name = slugify(state.answers["church.name"]);
      let ref = supabaseRef(state, env);
      const list = () =>
        parseJson(must(supabase(["projects", "list", "-o", "json"]), "list").stdout);

      // 2. Otherwise create one (or find the one an earlier run created).
      if (!ref) {
        let project = findProject(ctx.projects ?? list(), { name });
        if (!project) {
          const orgs = parseJson(must(supabase(["orgs", "list", "-o", "json"]), "orgs").stdout);
          const orgIds = (Array.isArray(orgs) ? orgs : []).map((o) => ({
            id: o.id ?? o.slug,
            name: o.name,
          }));
          const org = state.answers["supabase.org"] ?? (orgIds.length === 1 ? orgIds[0].id : null);
          if (!org) {
            throw new NeedsPerson("Which Supabase organization?", [
              orgIds.length
                ? "The Supabase account has several organizations:"
                : "The Supabase account has no organization yet. Create one at https://supabase.com/dashboard (any name, Free plan).",
              ...orgIds.map((o) => `  ${o.id}  ${o.name}`),
              ...(orgIds.length ? ["Pick one: npm run setup -- answer supabase.org=<id>"] : []),
              "Then run: npm run setup",
            ]);
          }
          if (!env.SUPABASE_DB_PASSWORD) {
            // Saved before the project exists so a crash can never lose it.
            writeEnv({ SUPABASE_DB_PASSWORD: generatePassword() });
            env = readEnv();
          }
          const region =
            state.answers["supabase.region"] || regionForTimezone(state.answers["church.timezone"]);
          log.info(`Creating Supabase project "${name}" in ${region}...`);
          must(
            supabase([
              "projects",
              "create",
              name,
              "--org-id",
              org,
              "--region",
              region,
              "--db-password",
              env.SUPABASE_DB_PASSWORD,
            ]),
            "supabase projects create",
          );
          project = findProject(list(), { name });
          if (!project) throw new Error(`Created project "${name}" but cannot find it in the list`);
        }
        ref = project.ref;
      }
      state.supabaseRef = ref;

      // 3. Wait until it is ready.
      for (let i = 0; i < 40; i++) {
        const p = findProject(list(), { ref });
        if (!p) {
          throw new NeedsPerson("This Supabase account cannot see the database", [
            `The database (${ref}) is not visible to the Supabase account the CLI is signed in to.`,
            "Run  npx supabase logout  then  npx supabase login  with the account that owns it,",
            "then run: npm run setup",
          ]);
        }
        if (p.status === "ACTIVE_HEALTHY") break;
        if (i === 0) log.info("Waiting for the database to finish starting (about 2 minutes)...");
        await sleep(10000);
        if (i === 39)
          throw new Waiting(
            "The database is still starting. Run npm run setup again in a few minutes.",
          );
      }

      // 4. Keys.
      if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_PUBLISHABLE_KEY) {
        const keys = pickApiKeys(
          parseJson(
            must(
              supabase(["projects", "api-keys", "--project-ref", ref, "--reveal", "-o", "json"]),
              "supabase projects api-keys",
            ).stdout,
          ),
        );
        if (!keys.publishable || !keys.secret)
          throw new Error("Could not read the project's API keys");
        const url = `https://${ref}.supabase.co`;
        writeEnv({
          VITE_SUPABASE_URL: url,
          SUPABASE_URL: url,
          VITE_SUPABASE_PUBLISHABLE_KEY: keys.publishable,
          SUPABASE_PUBLISHABLE_KEY: keys.publishable,
          SUPABASE_SERVICE_ROLE_KEY: keys.secret,
        });
        env = readEnv();
      }
      if (!env.VITE_SUPABASE_PROJECT_ID) writeEnv({ VITE_SUPABASE_PROJECT_ID: ref });
      if (!env.SUPABASE_DB_URL && env.SUPABASE_DB_PASSWORD) {
        writeEnv({
          SUPABASE_DB_URL: `postgresql://postgres:${env.SUPABASE_DB_PASSWORD}@db.${ref}.supabase.co:5432/postgres`,
        });
      }
      log.ok(`Database ${ref} is ready; keys are in .env`);
    },
  },
  {
    id: "env-file",
    title: "Generate this install's secrets",
    async run() {
      const env = readEnv();
      const updates = {};
      if (!/^v1,whsec_[A-Za-z0-9+/=]{40,}$/.test(env.SUPABASE_AUTH_HOOK_SECRET ?? "")) {
        updates.SUPABASE_AUTH_HOOK_SECRET = generateHookSecret();
      }
      if (!env.CRON_SECRET) updates.CRON_SECRET = generateHex(32);
      writeEnv(updates);
      log.ok("Email hook secret and cron secret are in .env");
    },
  },
  {
    id: "database",
    title: "Load the tables and starter content",
    async run(ctx) {
      const env = readEnv();
      const ref = supabaseRef(ctx.state, env);
      if (!env.SUPABASE_DB_PASSWORD) {
        throw new NeedsPerson("The database password is needed once", [
          "In Supabase → Project Settings → Database → Reset database password, generate one,",
          "copy it, and give it to your assistant. Assistant: put it in .env as",
          "SUPABASE_DB_PASSWORD=<password> (do not echo it), then run: npm run setup",
        ]);
      }
      must(
        supabase(["link", "--project-ref", ref], {
          env: { SUPABASE_DB_PASSWORD: env.SUPABASE_DB_PASSWORD },
        }),
        "supabase link",
      );
      log.info("Applying migrations (a minute or two)...");
      must(
        supabase(["db", "push", "--linked", "--yes"], {
          inherit: true,
          env: { SUPABASE_DB_PASSWORD: env.SUPABASE_DB_PASSWORD },
        }),
        "supabase db push",
      );
      must(supabase(["db", "query", "--linked", "--file", "supabase/seed.sql"]), "seed");
      const expected = readdirSync(resolve(ROOT, "supabase", "migrations")).filter((f) =>
        f.endsWith(".sql"),
      ).length;
      const r = await rpc(env, "applied_migration_count", { key: env.SUPABASE_SERVICE_ROLE_KEY });
      if (!r.ok || Number(r.json) < expected) {
        throw new Error(
          `Database reports ${r.text} migrations applied; this copy has ${expected}.`,
        );
      }
      log.ok(`${expected} migrations applied, starter content loaded`);
    },
  },
  {
    id: "vercel-env",
    title: "Give Vercel the environment variables",
    async run() {
      const env = readEnv();
      const targets = ["production", "preview", "development"];
      const current = Object.fromEntries(targets.map((t) => [t, pullVercelEnv(t)]));
      let set = 0;
      for (const key of VERCEL_ENV_KEYS) {
        const value = env[key];
        if (!value) continue;
        const stale = targets.filter((t) => current[t][key] !== value);
        if (stale.length) {
          setVercelEnv(key, value, stale);
          set += stale.length;
        }
      }
      log.ok(set ? `Set ${set} Vercel variable(s)` : "Vercel variables already match .env");
    },
  },
  {
    id: "deploy",
    title: "Build and deploy the site",
    async run(ctx) {
      const { state } = ctx;
      const { deploymentUrl, aliased } = deployPrebuilt(state, { fresh: true });
      const host = new URL(deploymentUrl).host;
      let alias = aliased;
      if (!alias) {
        const inspect = vercel(["inspect", host, "--json"]);
        alias = pickProductionAlias(inspect.stdout + inspect.stderr, {
          project: state.vercelProjectName,
          deploymentHost: host,
        });
      }
      state.vercelUrl = `https://${alias ?? `${state.vercelProjectName}.vercel.app`}`;
      state.deployedSiteUrl = readEnv().PUBLIC_SITE_URL || "";
      const up = await waitForSite(state.vercelUrl);
      if (!up)
        throw new Error(`Deployed, but ${state.vercelUrl}/api/version is not answering yet.`);
      log.ok(`Deployed: ${state.vercelUrl} (template ${up.template_version})`);
    },
  },
  {
    id: "site-url",
    title: "Tell the site its own address",
    isDone: (ctx) => {
      const want = desiredSiteUrl(ctx.state);
      return (
        Boolean(want) && readEnv().PUBLIC_SITE_URL === want && ctx.state.deployedSiteUrl === want
      );
    },
    async run(ctx) {
      const { state } = ctx;
      const want = desiredSiteUrl(state);
      if (!want) throw new Error("No site address yet; the deploy step has not finished.");
      writeEnv(siteUrlLines(want));
      setVercelEnv("PUBLIC_SITE_URL", want);
      // Vite only injects VITE_-prefixed vars into the client bundle, and the
      // canonical/og:url tags are rendered there (SETUP-02).
      setVercelEnv("VITE_PUBLIC_SITE_URL", want);
      deployPrebuilt(state);
      if (!(await waitForSite(want))) throw new Error(`${want}/api/version is not answering yet.`);
      state.deployedSiteUrl = want;
      log.ok(`The site knows it lives at ${want}`);
    },
  },
  {
    id: "auth-config",
    title: "Point Supabase sign-in emails at the site",
    followsSiteUrl: true,
    canConfirm: true,
    async run(ctx) {
      const ref = supabaseRef(ctx.state);
      const diff = supabase(["config", "diff", "--project-ref", ref]);
      if (/env\(/.test(diff.stdout + diff.stderr)) {
        throw new Error("supabase config diff still shows env(...): a .env line is blank.");
      }
      const push = supabase(["config", "push", "--project-ref", ref, "--yes"]);
      const check = supabase(["config", "diff", "--project-ref", ref, "--exit-code"]);
      if (push.code !== 0 || check.code !== 0) {
        const env = readEnv();
        throw new NeedsPerson(
          "Set two Supabase settings by hand",
          [
            "The Supabase CLI could not apply them. In the Supabase dashboard:",
            `  Authentication → URL Configuration: Site URL = ${env.PUBLIC_SITE_URL},`,
            `  Redirect URLs: add ${env.SUPABASE_AUTH_REDIRECT_URLS}`,
            "  Authentication → Hooks → Send Email Hook: enable, HTTPS,",
            `  URL = ${env.SUPABASE_AUTH_HOOK_URL}, secret = SUPABASE_AUTH_HOOK_SECRET from .env`,
            "Then run: npm run setup -- done auth-config",
          ],
          { canConfirm: true },
        );
      }
      log.ok("Supabase site URL, redirect list, and email hook match .env");
    },
  },
  {
    id: "owner",
    title: "Create the owner account",
    async run(ctx) {
      const env = readEnv();
      const email = ctx.state.answers["owner.email"];
      const unclaimed = await rpc(env, "owner_unclaimed");
      if (unclaimed.ok && unclaimed.json === false) {
        await assertExpectedOwner(env, email);
        log.ok(`${email} already owns this install`);
        return;
      }
      const password = generatePassword(20);
      const admin = `${env.SUPABASE_URL}/auth/v1/admin/users`;
      let r = await http(admin, {
        method: "POST",
        headers: serviceHeaders(env),
        body: { email, password, email_confirm: true },
      });
      let ownerId = r.ok ? r.json?.id : null;
      if (!r.ok) {
        // Already signed up (an earlier run, or the person tried the site): reset its password.
        const users = await http(`${admin}?page=1&per_page=1000`, { headers: serviceHeaders(env) });
        const user = (users.json?.users ?? []).find(
          (u) => String(u.email).toLowerCase() === email.toLowerCase(),
        );
        if (!user)
          throw new Error(`Creating the owner failed (HTTP ${r.status}): ${r.text.slice(0, 200)}`);
        r = await http(`${admin}/${user.id}`, {
          method: "PUT",
          headers: serviceHeaders(env),
          body: { password, email_confirm: true },
        });
        if (!r.ok) throw new Error(`Updating the owner failed (HTTP ${r.status})`);
        ownerId = user.id;
      }
      if (!ownerId) throw new Error("Creating the owner returned no account id");
      // SEC-05: the browser can no longer claim directly. Setup holds the
      // service-role key, which is the stronger proof of being the installer,
      // and claims for the named account.
      const claim = await rpc(env, "claim_owner_access_for", {
        key: env.SUPABASE_SERVICE_ROLE_KEY,
        body: { _user_id: ownerId },
      });
      if (!claim.ok) throw new Error(`claim_owner_access_for failed: ${claim.text.slice(0, 200)}`);
      const check = await rpc(env, "owner_unclaimed");
      if (check.json !== false) throw new Error("The owner claim did not stick");
      await assertExpectedOwner(env, email);
      mkdirSync(STATE_DIR, { recursive: true });
      writeFileSync(
        OWNER_PASSWORD_FILE,
        `Temporary password for ${email}:\n${password}\n\nSign in at ${env.PUBLIC_SITE_URL}/login, change it from the account menu, then delete this file.\n`,
        { mode: 0o600 },
      );
      ctx.state.ownerPasswordFile = ".setup/owner-temporary-password.txt";
      log.ok(`Owner account ${email} created and claimed`);
    },
  },
  {
    id: "church-info",
    title: "Save the church's details",
    async run(ctx) {
      const a = ctx.state.answers;
      const rows = [
        ["church.name", a["church.name"]],
        ["church.timezone", a["church.timezone"]],
        ["site.seo_title", a["church.name"]],
        ["onboarding.completed", "true"],
      ];
      if (a["church.location"]) rows.push(["church.location", a["church.location"]]);
      await upsertSettings(readEnv(), rows);
      log.ok("Church name, time zone, and location saved");
    },
  },
  {
    id: "email-worker",
    title: "Schedule the email queue worker",
    followsSiteUrl: true,
    async run() {
      const env = readEnv();
      const r = await http(`${env.PUBLIC_SITE_URL}/api/email/worker/install`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
        body: { site_url: env.PUBLIC_SITE_URL },
        timeoutMs: 30000,
      });
      if (!r.json?.ok) {
        throw new Error(`Email worker install said: ${r.json?.reason ?? r.text.slice(0, 200)}`);
      }
      log.ok("Email worker runs every minute");
    },
  },
  {
    id: "live",
    title: "Check the site is live",
    followsSiteUrl: true,
    async run() {
      const env = readEnv();
      const jobs = await http(`${env.PUBLIC_SITE_URL}/api/jobs/run`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
        timeoutMs: 60000,
      });
      if (!jobs.json?.ok) throw new Error(`The scheduler check failed (HTTP ${jobs.status})`);
      console.log(`\n  ${green(bold(`★ The site is live at ${env.PUBLIC_SITE_URL}`))}`);
      console.log(
        `    Admin: ${env.PUBLIC_SITE_URL}/admin   Church app: ${env.PUBLIC_SITE_URL}/app`,
      );
    },
  },
  {
    id: "resend-key",
    title: "Turn on email (Resend)",
    async run(ctx) {
      const env = readEnv();
      if (!env.RESEND_API_KEY) {
        throw new NeedsPerson("One key for email", [
          "The site is live. Email (sign-in links, password resets, receipts) needs one key:",
          "  1. Create a free account at https://resend.com/signup with the church's email.",
          "  2. Resend → API Keys → Create API key. Permission: Full access. Copy it (starts re_).",
          "  3. Give it to your assistant.",
          "Assistant: add it to .env as RESEND_API_KEY=re_... (do not echo it), then run: npm run setup",
        ]);
      }
      const check = await resend(env, "/domains");
      if (check.status === 401 || check.status === 403) {
        throw new NeedsPerson("That Resend key cannot manage domains", [
          "Create a new key in Resend → API Keys with Permission: Full access, replace",
          "RESEND_API_KEY in .env with it, then run: npm run setup",
        ]);
      }
      const from = ctx.state.emailDomainVerified
        ? `${ctx.state.answers["church.name"]} <${ctx.state.answers["email.from"] || `hello@${normalizeDomain(ctx.state.answers.domain)}`}>`
        : `${ctx.state.answers["church.name"]} <onboarding@resend.dev>`;
      await upsertSettings(env, [
        ["resend.api_key", env.RESEND_API_KEY],
        ["resend.from_address", from],
      ]);
      log.ok("Resend key saved in the app");
      if (!ctx.state.emailDomainVerified) {
        log.warn(
          "Until a domain is verified, Resend only delivers to the Resend account's own address.",
        );
      }
    },
  },
  // ------------------------------------------------ domain (last, optional)
  {
    id: "domain-add",
    title: "Add the church's domain to Vercel",
    when: hasDomain,
    async run(ctx) {
      const domain = normalizeDomain(ctx.state.answers.domain);
      const names = isApex(domain) ? [domain, `www.${domain}`] : [domain];
      for (const d of names) {
        const r = vercel(["domains", "add", d, ctx.state.vercelProjectName]);
        if (r.code !== 0 && !/already/i.test(r.stdout + r.stderr))
          must(r, `vercel domains add ${d}`);
      }
      log.ok(`${names.join(" and ")} added to the Vercel project`);
    },
  },
  {
    id: "resend-domain",
    title: "Add the domain to Resend",
    when: hasDomain,
    async run(ctx) {
      const env = readEnv();
      const domain = normalizeDomain(ctx.state.answers.domain);
      const list = await resend(env, "/domains");
      let found = (list.json?.data ?? []).find((d) => d.name === domain);
      if (!found) {
        const r = await resend(env, "/domains", { method: "POST", body: { name: domain } });
        if (!r.ok)
          throw new Error(`Resend refused the domain (HTTP ${r.status}): ${r.text.slice(0, 200)}`);
        found = r.json;
      }
      ctx.state.resendDomainId = found.id;
      log.ok(`${domain} added to Resend`);
    },
  },
  {
    id: "dns-records",
    title: "Add the DNS records",
    when: hasDomain,
    canConfirm: true,
    async run(ctx) {
      const { state } = ctx;
      const env = readEnv();
      const domain = normalizeDomain(state.answers.domain);
      const details = await resend(env, `/domains/${state.resendDomainId}`);
      const emailRows = resendRecords(domain, details.json?.records);
      const mode =
        state.answers["dns.mode"] === "vercel" && isApex(domain) ? "vercel" : "registrar";
      if (state.answers["dns.mode"] === "vercel" && mode !== "vercel") {
        log.warn(
          `${domain} is a subdomain, so its zone's nameservers stay put; adding records instead.`,
        );
      }

      if (mode === "registrar") {
        const rows = [...vercelSiteRecords(domain), ...emailRows];
        throw new NeedsPerson(
          `Add ${rows.length} DNS records for ${zoneOf(domain)}`,
          [
            "Sign in where the domain was bought (GoDaddy, Namecheap, Squarespace, Cloudflare...),",
            `open the DNS settings for ${zoneOf(domain)}, and add each row below exactly.`,
            "If a record with the same Type and Host already exists for the website rows, edit it",
            "instead of adding a second one. Leave every other record alone.",
            "",
            ...formatRecordTable(rows).split("\n"),
            "",
            "Then run: npm run setup -- done dns-records",
            "(Easier option: npm run setup -- answer dns.mode=vercel lets setup add every record",
            "itself after one nameserver change. Setup checks for existing email records first.)",
          ],
          { canConfirm: true },
        );
      }

      // Vercel nameservers: copy what the domain already relies on, then add ours.
      const zone = zoneOf(domain);
      const copied = [];
      const existing = [];
      try {
        for (const mx of await resolveMx(zone)) {
          existing.push({
            purpose: "existing email",
            host: "@",
            type: "MX",
            value: mx.exchange,
            priority: mx.priority,
          });
        }
      } catch {
        /* none */
      }
      for (const host of ["@", "_dmarc"]) {
        try {
          for (const txt of await resolveTxt(host === "@" ? zone : `${host}.${zone}`)) {
            existing.push({ purpose: "existing", host, type: "TXT", value: txt.join("") });
          }
        } catch {
          /* none */
        }
      }
      state.dnsAdded ??= [];
      for (const row of [...existing, ...emailRows]) {
        const key = `${row.type}|${row.host}|${row.value}`;
        if (state.dnsAdded.includes(key)) continue;
        const r = vercel(vercelDnsAddArgs(zone, row));
        if (r.code !== 0 && !/already exists|duplicate/i.test(r.stdout + r.stderr)) {
          must(r, `vercel dns add ${row.type} ${row.host}`);
        }
        state.dnsAdded.push(key);
        if (existing.includes(row)) copied.push(row);
      }
      throw new NeedsPerson(
        `Point ${zone} at Vercel's nameservers`,
        [
          "Setup added the email records to Vercel DNS.",
          ...(copied.length
            ? [
                "It also copied the domain's existing records so current email keeps working:",
                ...formatRecordTable(copied)
                  .split("\n")
                  .map((l) => `  ${l}`),
              ]
            : ["The domain has no existing email (MX) records, so nothing needed copying."]),
          "",
          "Before switching, open the DNS list at the registrar and look for anything else",
          "(for example a 'shop' or 'mail' CNAME, or other TXT verification records). Tell your",
          "assistant about each one so it can add it with  npx vercel dns add.",
          "",
          `Then, at the registrar, change the nameservers for ${zone} to:`,
          ...VERCEL_NAMESERVERS.map((n) => `  ${n}`),
          "Then run: npm run setup -- done dns-records",
        ],
        { canConfirm: true },
      );
    },
  },
  {
    id: "dns-live",
    title: "Wait for the domain to reach the site",
    when: hasDomain,
    async run(ctx) {
      const domain = normalizeDomain(ctx.state.answers.domain);
      const up = await waitForSite(`https://${domain}`, { tries: 3, delayMs: 5000 });
      if (!up) {
        throw new Waiting(`${domain} does not reach the site yet`, [
          "DNS changes usually take 15 minutes, sometimes a few hours. Nothing to do but wait.",
          "Run  npm run setup  again later; it carries on from here.",
          `Details: npx vercel domains inspect ${domain}`,
        ]);
      }
      ctx.state.domainLive = true;
      await upsertSettings(readEnv(), [["site.domain", domain]]);
      log.ok(`https://${domain} reaches the site; switching the site over to it`);
    },
  },
  {
    id: "email-domain",
    title: "Send email from the church's domain",
    when: hasDomain,
    async run(ctx) {
      const env = readEnv();
      const id = ctx.state.resendDomainId;
      await resend(env, `/domains/${id}/verify`, { method: "POST" });
      const r = await resend(env, `/domains/${id}`);
      const status = r.json?.status;
      if (status !== "verified") {
        if (status === "failed") {
          throw new NeedsPerson("Resend could not verify the email records", [
            "Check the email rows from the DNS step are exactly as given (a common mistake is",
            "the registrar adding the domain to the end of the Host a second time), then run:",
            "  npm run setup -- redo dns-records",
          ]);
        }
        throw new Waiting("Resend has not seen the email records yet", [
          "Usually a few minutes after the website works. Run  npm run setup  again later.",
        ]);
      }
      ctx.state.emailDomainVerified = true;
      const domain = normalizeDomain(ctx.state.answers.domain);
      const from = `${ctx.state.answers["church.name"]} <${ctx.state.answers["email.from"] || `hello@${domain}`}>`;
      await upsertSettings(env, [["resend.from_address", from]]);
      log.ok(`Email now sends from ${from}`);
    },
  },
  {
    id: "verify",
    title: "Final checks",
    isDone: () => false,
    async run(ctx) {
      const env = readEnv();
      const site = env.PUBLIC_SITE_URL;
      const checks = [];
      const add = (ok, label) => checks.push({ ok, label });
      const version = await waitForSite(site, { tries: 2 });
      add(Boolean(version), `${site}/api/version answers`);
      const jobs = await http(`${site}/api/jobs/run`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
        timeoutMs: 60000,
      }).catch(() => ({}));
      add(Boolean(jobs.json?.ok), "Scheduler accepts the cron secret");
      const queue = await http(`${site}/api/email/queue/process`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
        timeoutMs: 60000,
      }).catch(() => ({}));
      add(queue.ok === true, "Email worker runs");
      const expected = readdirSync(resolve(ROOT, "supabase", "migrations")).filter((f) =>
        f.endsWith(".sql"),
      ).length;
      const applied = await rpc(env, "applied_migration_count", {
        key: env.SUPABASE_SERVICE_ROLE_KEY,
      });
      add(Number(applied.json) >= expected, `Database has all ${expected} migrations`);
      const owners = await ownerEmails(env);
      const ownerEmail = String(ctx.state.answers?.["owner.email"] ?? "").toLowerCase();
      add(
        Array.isArray(owners) && owners.length > 0 && owners.every((e) => e === ownerEmail),
        `Owner account claimed by ${ownerEmail || "the expected owner"} and nobody else`,
      );
      const diff = supabase([
        "config",
        "diff",
        "--project-ref",
        supabaseRef(ctx.state, env),
        "--exit-code",
      ]);
      add(
        diff.code === 0 || ctx.state.done["auth-config"]?.confirmed,
        "Supabase auth settings match",
      );
      console.log("");
      for (const c of checks) console.log(`  ${c.ok ? green("✓") : red("✗")} ${c.label}`);
      const failed = checks.filter((c) => !c.ok);
      if (failed.length) {
        throw new Error(
          `${failed.length} check(s) failed. Admin → Settings → Diagnostics on the site explains each one.`,
        );
      }
      closeOut(ctx.state, env);
    },
  },
];

function closeOut(state, env) {
  const site = env.PUBLIC_SITE_URL;
  const domain = normalizeDomain(state.answers.domain);
  console.log(`\n${bold(green("Setup finished."))}\n`);
  console.log(bold("What is live"));
  console.log(`  Website     ${site}`);
  console.log(`  Admin       ${site}/admin`);
  console.log(`  Church app  ${site}/app`);
  console.log(
    `  Email       ${state.emailDomainVerified ? `from ${domain}` : "via Resend's test sender (verify a domain to email everyone)"}`,
  );
  console.log(`  Secrets     .env in this folder (keep a copy in the church's password manager)`);
  console.log(`\n${bold("Still yours to do")}`);
  const todo = [];
  if (state.ownerPasswordFile && existsSync(OWNER_PASSWORD_FILE)) {
    todo.push(
      `Sign in at ${site}/login with the temporary password in ${state.ownerPasswordFile}, change it from the account menu, then delete that file.`,
    );
  }
  if (!domain) {
    todo.push(
      "Use the church's own web address: npm run setup -- answer domain=yourchurch.org  then  npm run setup",
    );
  }
  todo.push(
    "Auto-deploy on every change: Vercel → this project → Settings → Git → Connect, and pick the church's GitHub repo.",
    "Optional extras (online giving, text messages, AI assistant): agents/setup-runbook.md Step 7, or Admin → Settings → Integrations.",
    "On your phone: open /app/install and add the app to the home screen.",
    "Run  npm run backup  once, and the restore drill in docs/BACKUPS.md this week.",
  );
  todo.forEach((t, i) => console.log(`  ${i + 1}. ${t}`));
  console.log(`\nEverything else: docs/OWNING_THIS_PLATFORM.md`);
  console.log(
    `Learn to run it with help (optional, paid community): https://www.kingdomlab.io/community`,
  );
}

// ------------------------------------------------------------------ runner

function applicable(step, ctx) {
  return !step.when || step.when(ctx);
}

function isDone(step, ctx) {
  if (step.isDone) return step.isDone(ctx);
  const rec = ctx.state.done[step.id];
  if (!rec) return false;
  if (step.followsSiteUrl && rec.siteUrl !== readEnv().PUBLIC_SITE_URL) return false;
  return true;
}

function markDone(step, ctx, extra = {}) {
  ctx.state.done[step.id] = {
    at: new Date().toISOString(),
    ...(step.followsSiteUrl ? { siteUrl: readEnv().PUBLIC_SITE_URL } : {}),
    ...extra,
  };
}

function finish(result, stepId, code) {
  console.log(`\nSETUP_RESULT=${result}${stepId ? ` step=${stepId}` : ""}`);
  process.exit(code);
}

async function runAll(state) {
  const ctx = { state };
  // Re-evaluate from the top after every step: a later step (the domain
  // switch) can make earlier ones due again (site URL, auth config, worker).
  for (let guard = 0; guard < 100; guard++) {
    const step = STEPS.find((s) => applicable(s, ctx) && !isDone(s, ctx));
    if (!step) break;
    log.step(step.title);
    try {
      await step.run(ctx);
      markDone(step, ctx);
      saveState(state);
      if (step.id === "verify") break;
    } catch (err) {
      saveState(state);
      if (err instanceof NeedsPerson) {
        console.log(`\n${bold(yellow(`━━ NEEDS YOU: ${err.message} ━━`))}`);
        for (const line of err.lines) console.log(`  ${line}`);
        finish("needs-person", step.id, 2);
      }
      if (err instanceof Waiting) {
        console.log(`\n${bold(cyan(`━━ WAITING: ${err.message} ━━`))}`);
        for (const line of err.lines) console.log(`  ${line}`);
        finish("waiting", step.id, 3);
      }
      console.error(`\n${red(bold(`✗ ${step.title}`))}\n${red(err.message)}`);
      console.error(
        "\nFix the cause (the message above says what failed), then run  npm run setup  again.\n" +
          "It resumes from this step. agents/setup-runbook.md has the manual version of every step.",
      );
      finish("error", step.id, 1);
    }
  }
  finish("finished", null, 0);
}

function printStatus(state) {
  const ctx = { state };
  let nextShown = false;
  for (const s of STEPS) {
    if (!applicable(s, ctx)) {
      console.log(`  -  ${s.id.padEnd(16)} ${s.title} (skipped: no domain yet)`);
      continue;
    }
    const done = s.id === "verify" ? Boolean(state.done.verify) : isDone(s, ctx);
    const mark = done ? green("✓") : !nextShown ? yellow("→") : " ";
    if (!done) nextShown = true;
    console.log(`  ${mark}  ${s.id.padEnd(16)} ${s.title}`);
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const state = loadState();
  state.answers ??= {};
  state.done ??= {};

  if (cmd === "status") {
    printStatus(state);
    return;
  }
  if (cmd === "answer") {
    const given = parseAnswerArgs(rest);
    if (given.domain !== undefined) {
      const d = normalizeDomain(given.domain);
      const clearing = /^(|none|no|later)$/i.test(given.domain.trim());
      if (!clearing && !d)
        throw new Error(`"${given.domain}" is not a domain like gracechurch.org`);
      if (d !== normalizeDomain(state.answers.domain)) {
        state.domainLive = false;
        state.emailDomainVerified = false;
        for (const id of [
          "domain-add",
          "resend-domain",
          "dns-records",
          "dns-live",
          "email-domain",
        ]) {
          delete state.done[id];
        }
      }
      given.domain = d ?? "";
    }
    Object.assign(state.answers, given);
    saveState(state);
    const { invalid } = checkAnswers(state.answers);
    for (const i of invalid) console.log(`  ${yellow("!")} ${i.field.key}: ${i.error}`);
    console.log(`Saved ${Object.keys(given).join(", ")}. Next: npm run setup`);
    return;
  }
  if (cmd === "done" || cmd === "redo") {
    const step = STEPS.find((s) => s.id === rest[0]);
    if (!step)
      throw new Error(`Unknown step "${rest[0]}". Steps: ${STEPS.map((s) => s.id).join(", ")}`);
    if (cmd === "done") {
      if (!step.canConfirm) {
        throw new Error(`"${step.id}" is checked automatically; just run npm run setup`);
      }
      markDone(step, { state }, { confirmed: true });
    } else {
      delete state.done[step.id];
    }
    saveState(state);
    console.log(`${cmd === "done" ? "Marked" : "Cleared"} ${step.id}. Next: npm run setup`);
    return;
  }
  if (cmd && cmd !== "run") {
    throw new Error(
      `Unknown command "${cmd}". Use: status, answer, done, redo (or nothing to run).`,
    );
  }
  await runAll(state);
}

main().catch((err) => {
  console.error(red(err.message));
  finish("error", null, 1);
});
