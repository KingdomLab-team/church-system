# Database verification

`npm run db:verify` proves that every migration in `supabase/migrations/`
applies cleanly, in order, from an empty database, and that the row-level
security assertions in `supabase/tests/` hold. `npm run db:types` does the
same and then regenerates `src/integrations/supabase/types.ts` from the
resulting schema.

Run it before opening a pull request that touches `supabase/`, and after
pulling template updates into a church clone (see `docs/UPDATING.md`). It
never touches a linked or remote project: it does not read
`supabase/config.toml` and never issues `supabase db push`.

## One command

```bash
npm run db:verify           # migrations + RLS tests
npm run db:types            # ...then regenerate types.ts (review with git diff)
npm run db:verify -- --keep # leave the scratch database running for poking around
```

Expected output ends with `database verification passed`. The exit code is
non-zero on the first migration or assertion that fails, and the failing file
and Postgres error are printed.

## What it needs

The runner picks the highest-fidelity path it can find, in this order:

| Mode       | Needs                                               | Fidelity                                                                                                                                        |
| ---------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase` | Docker running + Supabase CLI (`npm i -g supabase`) | Full. `supabase start` and `supabase db reset` give the real platform schema (auth, storage, pgmq, vault, realtime). Use this whenever you can. |
| `postgres` | `psql` + any PostgreSQL 15+ server                  | High for RLS and schema; the platform-only pieces are shimmed (below).                                                                          |

Force a mode with `--mode=supabase` or `--mode=postgres`.

In `postgres` mode the runner:

1. uses `DATABASE_URL` (or `--db-url=...`) if set, otherwise starts a
   temporary cluster with the local `initdb`/`pg_ctl` binaries and removes it
   afterwards;
2. creates a scratch database and loads `scripts/db/supabase-shim.sql`;
3. applies every migration in filename order, with the four platform-only
   extensions (`pg_net`, `pg_cron`, `supabase_vault`, `pgmq`) rewritten to
   comments, because a plain Postgres cannot install them;
4. runs every `supabase/tests/*.sql` with `ON_ERROR_STOP` and counts the
   `ok:` notices;
5. drops the scratch database (unless `--keep`).

### What the shim does and does not reproduce

`scripts/db/supabase-shim.sql` recreates the parts of the Supabase platform
that this repo's migrations reference:

- **Faithful:** `auth.uid()`, `auth.role()`, `auth.jwt()`, `auth.email()`
  read `request.jwt.claims` exactly like the platform functions, so every RLS
  policy evaluates the same way. The `anon`, `authenticated` and
  `service_role` roles exist with the platform's default privileges. `pgmq`
  is a working re-implementation of `create`, `send`, `read` (with visibility
  timeouts), `delete` and `archive`.
- **Structural only:** `storage.objects` / `storage.buckets` (policies apply,
  no files are stored), `realtime.messages` and `realtime.topic()`,
  `vault.secrets` (stored in the clear, never for real use), `net.http_post`
  (queues a row, sends nothing), `cron.schedule` / `cron.unschedule` (a table,
  nothing runs).

If you change a migration to depend on something the shim does not model, add
it to the shim in the same pull request or the plain-Postgres path will stop
working for everyone.

## Regenerating types without Docker

`supabase gen types` shells out to a Docker image, so it cannot run in
`postgres` mode. `--types` instead uses the same generator library the CLI
uses (`@supabase/postgrest-typegen`), fetched once into
`node_modules/.cache/db-verify/` so the repository takes no new dependency.
The output is formatted with the repo's Prettier config; the only intended
difference from CLI output is whitespace.

## Writing a test script

Copy the structure of `supabase/tests/rls-groups.sql`:

- wrap everything in `BEGIN; ... ROLLBACK;` so nothing persists;
- insert fixture users straight into `auth.users` with fixed UUIDs (the
  `handle_new_user` trigger creates their profiles);
- impersonate with `pg_temp.as_user(uuid)`, `pg_temp.as_anon()` and
  `pg_temp.as_postgres()`;
- assert with `pg_temp.check('label', boolean)`, which raises on failure and
  emits `NOTICE: ok: label` on success (the runner counts those);
- for "must be denied" cases, wrap the statement in a `DO` block and catch
  `insufficient_privilege OR check_violation`.

Cover anon, member, leader, staff and owner separately, and prefer asserting
the private outcome (a count of zero) over asserting the happy path only.

## Troubleshooting

- **`psql is required`** – install `postgresql-client` (Debian/Ubuntu),
  `brew install libpq` (macOS, then add it to PATH), or the PostgreSQL
  installer on Windows.
- **`No database available`** – either start Docker and install the Supabase
  CLI, or set `DATABASE_URL` to any PostgreSQL 15+ server where your user can
  `CREATE DATABASE`, or install the PostgreSQL server package so a temporary
  cluster can be started locally.
- **Running as root with no `postgres` system user** – the runner cannot
  start a temporary cluster (`initdb` refuses root). Set `DATABASE_URL`.
- **A migration fails only in `postgres` mode** – check whether it uses a
  platform feature the shim does not model (see the list above) before
  assuming the migration is wrong. Confirm with `--mode=supabase` on a machine
  with Docker.
- **A migration fails in both modes** – it will fail on `supabase db push`
  too. Fix the migration; never edit an already-applied migration file in a
  church clone, add a new one.
