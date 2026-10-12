#!/usr/bin/env node
// Compare this church clone with the template it was cloned from.
//
//   npm run update:check                 # local checkout vs the `upstream` remote
//   npm run update:check -- --url https://church.example.org   # also read that deploy's /api/version
//   npm run update:check -- --strict     # exit 1 when behind (for CI)
//
// Needs a git remote named `upstream` pointing at the template repository:
//   git remote add upstream https://github.com/kingdom-lab/church-platform.git  # TODO(kingdom-lab): confirm repo URL
// See docs/UPDATING.md for the full update procedure.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const strict = args.includes("--strict");
const urlIdx = args.indexOf("--url");
const deployUrl = urlIdx >= 0 ? args[urlIdx + 1] : null;
const branch = process.env.TEMPLATE_BRANCH || "main";

const log = {
  ok: (m) => console.log(`\x1b[32m✓\x1b[0m ${m}`),
  info: (m) => console.log(`\x1b[36m›\x1b[0m ${m}`),
  warn: (m) => console.log(`\x1b[33m!\x1b[0m ${m}`),
  fail: (m) => console.error(`\x1b[31m✗ ${m}\x1b[0m`),
};

function git(...a) {
  return execFileSync("git", a, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function compareVersions(a, b) {
  const parse = (v) =>
    v
      .replace(/^v/, "")
      .split(/[.-]/)
      .map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    if (typeof x === "number") return 1;
    if (typeof y === "number") return -1;
    return String(x).localeCompare(String(y));
  }
  return 0;
}

const local = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const localVersion = local.version ?? "0.0.0";
let localCommit = "unknown";
try {
  localCommit = git("rev-parse", "--short", "HEAD");
} catch {
  /* not a git checkout */
}
log.info(`local: template ${localVersion} at ${localCommit}`);

let behind = false;

// --- upstream ---------------------------------------------------------------
let upstreamUrl = null;
try {
  upstreamUrl = git("remote", "get-url", "upstream");
} catch {
  /* no upstream */
}
if (!upstreamUrl) {
  log.warn("No `upstream` git remote. Add the template repository to compare against it:");
  console.log("    git remote add upstream https://github.com/kingdom-lab/church-platform.git");
} else {
  try {
    execFileSync("git", ["fetch", "upstream", branch, "--quiet"], { cwd: ROOT, stdio: "ignore" });
    const upstreamPkg = JSON.parse(git("show", `upstream/${branch}:package.json`));
    const upstreamVersion = upstreamPkg.version ?? "0.0.0";
    const upstreamCommit = git("rev-parse", "--short", `upstream/${branch}`);
    const cmp = compareVersions(localVersion, upstreamVersion);
    const commitsBehind = Number(git("rev-list", "--count", `HEAD..upstream/${branch}`) || 0);
    const commitsAhead = Number(git("rev-list", "--count", `upstream/${branch}..HEAD`) || 0);
    if (cmp < 0 || commitsBehind > 0) {
      behind = true;
      log.warn(
        `template ${upstreamVersion} at ${upstreamCommit}: this clone is ${commitsBehind} commit(s) behind${cmp < 0 ? ` (version ${localVersion} < ${upstreamVersion})` : ""}`,
      );
    } else {
      log.ok(`template ${upstreamVersion} at ${upstreamCommit}: up to date`);
    }
    if (commitsAhead > 0)
      log.info(`${commitsAhead} local commit(s) not in the template (your customizations)`);
    const newMigrations = git(
      "diff",
      "--name-only",
      "--diff-filter=A",
      `HEAD...upstream/${branch}`,
      "--",
      "supabase/migrations",
    )
      .split("\n")
      .filter(Boolean);
    if (newMigrations.length) {
      log.info(`${newMigrations.length} new migration(s) in the template:`);
      for (const m of newMigrations) console.log(`    ${m.replace("supabase/migrations/", "")}`);
    }
    const touchedCustom = git(
      "diff",
      "--name-only",
      `HEAD...upstream/${branch}`,
      "--",
      "src/custom",
      "src/routes/custom",
    )
      .split("\n")
      .filter(Boolean);
    if (touchedCustom.length)
      log.warn(
        `the template touched files under src/custom (it should not): ${touchedCustom.join(", ")}`,
      );
    if (behind) {
      console.log("\nTo update (see docs/UPDATING.md):");
      console.log(`    git merge upstream/${branch}`);
      console.log(
        "    npm ci && npm run db:verify && npm run typecheck && npm run lint && npm test && npm run build",
      );
      console.log("    supabase db push   # apply the new migrations to the church's project");
    }
  } catch (e) {
    log.fail(`could not read the template: ${e.message?.split("\n")[0] ?? e}`);
  }
}

// --- a deployed instance ---------------------------------------------------
if (deployUrl) {
  try {
    const res = await fetch(new URL("/api/version", deployUrl), {
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const v = await res.json();
    const cmp = compareVersions(v.template_version ?? "0.0.0", localVersion);
    const line = `${deployUrl}: template ${v.template_version} at ${String(v.commit ?? "unknown").slice(0, 7)}${v.built_at ? ` (built ${v.built_at})` : ""}`;
    if (cmp < 0) {
      behind = true;
      log.warn(`${line}: behind this checkout (${localVersion})`);
    } else log.ok(line);
  } catch (e) {
    log.fail(`could not read ${deployUrl}/api/version: ${e.message ?? e}`);
  }
}

if (strict && behind) process.exit(1);
