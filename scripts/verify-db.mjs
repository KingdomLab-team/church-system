#!/usr/bin/env node
// Database verification harness.
//
// Applies every migration in supabase/migrations to a throwaway database, runs
// every RLS assertion script in supabase/tests, and optionally regenerates
// src/integrations/supabase/types.ts from the resulting schema.
//
// Usage:
//   npm run db:verify                 # migrations + RLS tests
//   npm run db:verify -- --types      # ...and regenerate types.ts
//   npm run db:verify -- --keep       # leave the scratch database running
//   npm run db:verify -- --seed-demo  # also load supabase/seed.demo.sql after the tests
//   npm run db:verify -- --mode=postgres --db-url=postgresql://...  # use your own server
//
// Modes (auto-detected unless --mode is given):
//   supabase  Docker + Supabase CLI. `supabase start` + `supabase db reset`
//             gives the real platform schema (auth, storage, pgmq, vault...).
//             This is the high-fidelity path; use it whenever you can.
//   postgres  A plain PostgreSQL 15+ server. The runner creates a scratch
//             database, loads scripts/db/supabase-shim.sql (a re-creation of
//             the platform schema that this repo's migrations touch), and
//             applies the migrations with the four platform-only extensions
//             (pg_net, pg_cron, supabase_vault, pgmq) rewritten to no-ops.
//             If no --db-url / DATABASE_URL is given and PostgreSQL server
//             binaries are on the machine, a temporary cluster is started in
//             a temp directory and torn down afterwards.
//
// Exit code is non-zero on the first migration or test failure. Nothing here
// ever touches a linked remote project: supabase/config.toml is not read and
// no `supabase db push` is issued.

import { spawnSync, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  chownSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const TESTS_DIR = join(ROOT, "supabase", "tests");
const SHIM_SQL = join(ROOT, "scripts", "db", "supabase-shim.sql");
const TYPES_FILE = join(ROOT, "src", "integrations", "supabase", "types.ts");
const TYPEGEN_CACHE = join(ROOT, "node_modules", ".cache", "db-verify");

// Platform-only extensions that a plain Postgres cannot install. In postgres
// mode their CREATE EXTENSION statements become comments; the shim provides
// the functions and tables the migrations use from them.
const SHIMMED_EXTENSIONS = ["pg_net", "pg_cron", "supabase_vault", "pgmq"];

const args = parseArgs(process.argv.slice(2));
const log = {
  ok: (m) => console.log(`\x1b[32m✓\x1b[0m ${m}`),
  info: (m) => console.log(`\x1b[36m›\x1b[0m ${m}`),
  warn: (m) => console.log(`\x1b[33m!\x1b[0m ${m}`),
  fail: (m) => console.error(`\x1b[31m✗ ${m}\x1b[0m`),
};

function parseArgs(argv) {
  const out = {
    mode: "auto",
    dbUrl: process.env.DATABASE_URL ?? null,
    types: false,
    keep: false,
    seedDemo: false,
    help: false,
  };
  for (const a of argv) {
    if (a === "--types") out.types = true;
    else if (a === "--keep") out.keep = true;
    else if (a === "--seed-demo") out.seedDemo = true;
    else if (a === "-h" || a === "--help") out.help = true;
    else if (a.startsWith("--mode=")) out.mode = a.slice(7);
    else if (a.startsWith("--db-url=")) out.dbUrl = a.slice(9);
    else {
      log.fail(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (!["auto", "supabase", "postgres"].includes(out.mode)) {
    log.fail(`--mode must be auto, supabase or postgres (got ${out.mode})`);
    process.exit(2);
  }
  return out;
}

if (args.help) {
  console.log(
    readFileSync(fileURLToPath(import.meta.url), "utf8")
      .split("\n")
      .filter((l) => l.startsWith("//"))
      .map((l) => l.slice(3))
      .join("\n"),
  );
  process.exit(0);
}

function which(bin) {
  const r = spawnSync("sh", ["-c", `command -v ${bin}`], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, {
    encoding: "utf8",
    stdio: opts.quiet ? "pipe" : ["ignore", "pipe", "pipe"],
    ...opts.spawn,
  });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function dockerReachable() {
  return run("docker", ["info"], { quiet: true }).status === 0;
}

function findPgBin(name) {
  const onPath = which(name);
  if (onPath) return onPath;
  const base = "/usr/lib/postgresql";
  if (existsSync(base)) {
    const versions = readdirSync(base)
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => b - a);
    for (const v of versions) {
      const p = join(base, String(v), "bin", name);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

const psql = findPgBin("psql");
function psqlFile(dbUrl, file, label) {
  const r = run(psql, ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", dbUrl, "-f", file], {
    quiet: true,
  });
  if (r.status !== 0) {
    log.fail(`${label} failed`);
    const lines = (r.stderr + r.stdout)
      .split("\n")
      .filter((l) => /ERROR|DETAIL|HINT|CONTEXT|LINE/.test(l));
    console.error(lines.slice(0, 20).join("\n"));
    return false;
  }
  return r;
}

function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

function testFiles() {
  if (!existsSync(TESTS_DIR)) return [];
  return readdirSync(TESTS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

// ---------------------------------------------------------------------------
// Mode selection
// ---------------------------------------------------------------------------
let mode = args.mode;
const supabaseCli = which("supabase");
if (mode === "auto") {
  if (supabaseCli && dockerReachable()) mode = "supabase";
  else mode = "postgres";
}
if (!psql) {
  log.fail("psql is required (PostgreSQL client). Install postgresql-client and re-run.");
  process.exit(1);
}

let dbUrl = args.dbUrl;
let cleanup = () => {};
let shimmed = false;

if (mode === "supabase") {
  if (!supabaseCli) {
    log.fail("Supabase CLI not found on PATH (needed for --mode=supabase).");
    process.exit(1);
  }
  if (!dockerReachable()) {
    log.fail(
      "Docker daemon is not reachable (needed for --mode=supabase). Start Docker or use --mode=postgres.",
    );
    process.exit(1);
  }
  log.info("mode: supabase (Docker + Supabase CLI, full platform schema)");
  const start = run(supabaseCli, ["start", "--ignore-health-check"], {
    spawn: { cwd: ROOT, stdio: "inherit" },
  });
  if (start.status !== 0) {
    log.fail("supabase start failed");
    process.exit(1);
  }
  // `db reset` applies every migration in order (and seed.sql, which is idempotent).
  const reset = run(supabaseCli, ["db", "reset", "--local"], {
    spawn: { cwd: ROOT, stdio: "inherit" },
  });
  if (reset.status !== 0) {
    log.fail("supabase db reset failed: a migration does not apply cleanly. See the output above.");
    process.exit(1);
  }
  log.ok(`${migrationFiles().length} migrations applied by supabase db reset`);
  const status = run(supabaseCli, ["status", "-o", "env"], { quiet: true, spawn: { cwd: ROOT } });
  const m = status.stdout.match(/DB_URL="?([^"\n]+)"?/);
  if (!m) {
    log.fail("Could not read DB_URL from `supabase status`");
    process.exit(1);
  }
  dbUrl = m[1];
  if (!args.keep)
    cleanup = () =>
      run(supabaseCli, ["stop", "--no-backup"], { quiet: true, spawn: { cwd: ROOT } });
} else {
  shimmed = true;
  if (supabaseCli && !dockerReachable())
    log.warn(
      "Supabase CLI found but Docker is not reachable; falling back to plain Postgres + shim.",
    );
  if (!dbUrl) {
    const started = startTempCluster();
    dbUrl = started.url;
    cleanup = started.stop;
  }
  log.info(`mode: postgres (plain PostgreSQL + scripts/db/supabase-shim.sql)`);
  const scratchDb = `verify_${Date.now().toString(36)}`;
  const admin = run(
    psql,
    ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", dbUrl, "-c", `CREATE DATABASE ${scratchDb}`],
    { quiet: true },
  );
  if (admin.status !== 0) {
    log.fail(`Could not create scratch database on ${redact(dbUrl)}:\n${admin.stderr}`);
    cleanup();
    process.exit(1);
  }
  const base = dbUrl;
  dbUrl = replaceDatabase(dbUrl, scratchDb);
  const prevCleanup = cleanup;
  cleanup = () => {
    if (!args.keep)
      run(psql, ["-X", "-q", "-d", base, "-c", `DROP DATABASE IF EXISTS ${scratchDb}`], {
        quiet: true,
      });
    prevCleanup();
  };
  if (!psqlFile(dbUrl, SHIM_SQL, "supabase shim")) {
    cleanup();
    process.exit(1);
  }
  log.ok("platform shim loaded (auth, storage, realtime, vault, pgmq, net, cron)");

  const tmp = mkdtempSync(join(tmpdir(), "db-verify-"));
  const re = new RegExp(
    `^(\\s*)CREATE EXTENSION (IF NOT EXISTS )?(${SHIMMED_EXTENSIONS.join("|")})( SCHEMA [a-z_]+)?;`,
    "gm",
  );
  let applied = 0;
  for (const f of migrationFiles()) {
    const sql = readFileSync(join(MIGRATIONS_DIR, f), "utf8").replace(
      re,
      "$1-- [db-verify shim] CREATE EXTENSION $3 skipped on plain Postgres",
    );
    const tmpFile = join(tmp, f);
    writeFileSync(tmpFile, sql);
    if (!psqlFile(dbUrl, tmpFile, `migration ${f}`)) {
      log.fail(`${applied} migrations applied before the failure.`);
      rmSync(tmp, { recursive: true, force: true });
      cleanup();
      process.exit(1);
    }
    applied++;
  }
  rmSync(tmp, { recursive: true, force: true });
  log.ok(`${applied} migrations applied in order`);
}

// ---------------------------------------------------------------------------
// RLS test scripts
// ---------------------------------------------------------------------------
const tests = testFiles();
let failed = 0;
for (const f of tests) {
  const r = psqlFile(dbUrl, join(TESTS_DIR, f), `test ${f}`);
  if (!r) {
    failed++;
    continue;
  }
  const checks = (r.stderr.match(/NOTICE:\s+ok:/g) ?? []).length;
  log.ok(`${f}: ${checks} checks passed`);
}

// ---------------------------------------------------------------------------
// Demo seed (opt-in): proves supabase/seed.demo.sql still loads and resets.
// ---------------------------------------------------------------------------
if (args.seedDemo && failed === 0) {
  const demoSeed = join(ROOT, "supabase", "seed.demo.sql");
  if (!psqlFile(dbUrl, demoSeed, "demo seed (first run)")) failed++;
  else if (!psqlFile(dbUrl, demoSeed, "demo seed (re-run, must reset cleanly)")) failed++;
  else log.ok("seed.demo.sql: loaded twice (second run reset the first)");
}
if (tests.length === 0) log.warn("no test scripts found in supabase/tests");

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
if (args.types && failed === 0) {
  try {
    const before = existsSync(TYPES_FILE) ? readFileSync(TYPES_FILE, "utf8") : "";
    let generated;
    if (mode === "supabase") {
      const r = run(supabaseCli, ["gen", "types", "typescript", "--local", "--schema", "public"], {
        quiet: true,
        spawn: { cwd: ROOT },
      });
      if (r.status !== 0) throw new Error(r.stderr);
      generated = r.stdout;
    } else {
      generated = await generateTypesWithoutDocker(dbUrl);
    }
    writeFileSync(TYPES_FILE, generated);
    const prettier = join(ROOT, "node_modules", ".bin", "prettier");
    if (existsSync(prettier))
      run(prettier, ["--write", TYPES_FILE], { quiet: true, spawn: { cwd: ROOT } });
    const after = readFileSync(TYPES_FILE, "utf8");
    if (after === before) log.ok("types.ts is already in sync with the database");
    else
      log.ok(
        "types.ts regenerated (review the diff with git diff src/integrations/supabase/types.ts)",
      );
  } catch (e) {
    log.fail(`type generation failed: ${e.message ?? e}`);
    failed++;
  }
}

cleanup();
if (failed > 0) {
  log.fail(`${failed} step(s) failed`);
  process.exit(1);
}
log.ok(
  `database verification passed${shimmed ? " (plain Postgres + shim; re-run with Docker for full platform fidelity)" : ""}`,
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function redact(url) {
  return url.replace(/:\/\/([^:@/]+):[^@]+@/, "://$1:***@");
}

function replaceDatabase(url, db) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

function startTempCluster() {
  const initdb = findPgBin("initdb");
  const pgCtl = findPgBin("pg_ctl");
  if (!initdb || !pgCtl) {
    log.fail(
      "No database available. Either:\n" +
        "  - install Docker and the Supabase CLI (npm run db:verify then uses `supabase start`), or\n" +
        "  - point DATABASE_URL / --db-url at a PostgreSQL 15+ server you can create databases on, or\n" +
        "  - install PostgreSQL server binaries (initdb, pg_ctl) so a temporary cluster can be started here.",
    );
    process.exit(1);
  }
  const port = 54329 + Math.floor(Math.random() * 1000);
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  // initdb refuses to run as root; hand off to the postgres system user when there is one.
  const asPg = (cmd) =>
    isRoot ? ["su", ["postgres", "-s", "/bin/sh", "-c", cmd]] : ["sh", ["-c", cmd]];
  let dir;
  if (isRoot) {
    if (run("id", ["postgres"], { quiet: true }).status !== 0) {
      log.fail(
        "Running as root and no `postgres` system user exists to own a temporary cluster. Set DATABASE_URL instead.",
      );
      process.exit(1);
    }
    dir = join("/var/tmp", `db-verify-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const uid = Number(execFileSync("id", ["-u", "postgres"], { encoding: "utf8" }).trim());
    const gid = Number(execFileSync("id", ["-g", "postgres"], { encoding: "utf8" }).trim());
    chownSync(dir, uid, gid);
  } else {
    dir = mkdtempSync(join(tmpdir(), "db-verify-pg-"));
  }
  const data = join(dir, "data");
  const init = run(...asPg(`${initdb} -D ${data} -U postgres --auth=trust >/dev/null`), {
    quiet: true,
  });
  if (init.status !== 0) {
    log.fail(`initdb failed:\n${init.stderr}`);
    process.exit(1);
  }
  const start = run(
    ...asPg(
      `${pgCtl} -D ${data} -o "-p ${port} -k ${dir} -c listen_addresses=127.0.0.1" -l ${join(dir, "log")} -w start`,
    ),
    { quiet: true },
  );
  if (start.status !== 0) {
    log.fail(`pg_ctl start failed:\n${start.stderr}\n${start.stdout}`);
    process.exit(1);
  }
  log.info(`temporary PostgreSQL cluster started on 127.0.0.1:${port}`);
  const url = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  return {
    url,
    stop: () => {
      if (args.keep) {
        log.info(`--keep: cluster left running at ${url} (data dir ${data})`);
        return;
      }
      run(...asPg(`${pgCtl} -D ${data} -m fast -w stop >/dev/null`), { quiet: true });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Without Docker the Supabase CLI cannot generate types (it shells out to the
// postgres-meta image). Use the same generator library the CLI uses, fetched
// into node_modules/.cache on first use so the repo takes no new dependency.
async function generateTypesWithoutDocker(url) {
  const pkgDir = join(TYPEGEN_CACHE, "node_modules");
  const typegenEntry = join(pkgDir, "@supabase", "postgrest-typegen", "dist", "index.js");
  const pgEntry = join(pkgDir, "pg", "lib", "index.js");
  if (!existsSync(typegenEntry) || !existsSync(pgEntry)) {
    log.info(
      "fetching @supabase/postgrest-typegen and pg into node_modules/.cache/db-verify (one time)",
    );
    mkdirSync(TYPEGEN_CACHE, { recursive: true });
    if (!existsSync(join(TYPEGEN_CACHE, "package.json")))
      writeFileSync(
        join(TYPEGEN_CACHE, "package.json"),
        '{"name":"db-verify-cache","private":true}\n',
      );
    const r = run(
      "npm",
      ["install", "--no-audit", "--no-fund", "--silent", "pg@8", "@supabase/postgrest-typegen@0.2"],
      { quiet: true, spawn: { cwd: TYPEGEN_CACHE } },
    );
    if (r.status !== 0) throw new Error(`npm install for the type generator failed:\n${r.stderr}`);
  }
  const typegen = await import(pathToFileURL(typegenEntry).href);
  const pg = (await import(pathToFileURL(pgEntry).href)).default;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    // introspect() issues its queries sequentially; serialize them explicitly anyway.
    let chain = Promise.resolve();
    const queryable = {
      query: (sql) => {
        const next = chain.then(() => client.query(sql)).then((res) => ({ rows: res.rows }));
        chain = next.catch(() => {});
        return next;
      },
    };
    const meta = typegen.sortGeneratorMetadata(
      await typegen.introspect(queryable, { includedSchemas: ["public"], excludedSchemas: [] }),
    );
    const postgrestVersion =
      (readFileSync(TYPES_FILE, "utf8").match(/PostgrestVersion: "([^"]+)"/) ?? [])[1] ?? "14.5";
    return await typegen.generateTypescript(meta, {
      detectOneToOneRelationships: true,
      postgrestVersion,
      defaultSchema: "public",
    });
  } finally {
    await client.end();
  }
}
