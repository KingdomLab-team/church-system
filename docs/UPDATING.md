# Updating a church's copy from the template

Every church runs its own copy of this repository, its own Supabase project
and its own hosting. Improvements land in the template first; this page is
how a copy picks them up without losing what the church has customised.

If you are not comfortable with git, hand this page to your tech helper.
The whole thing is usually a ten-minute job.

## Where am I?

**Admin → Settings → Ownership** shows the template version and build commit
this installation runs. The same numbers are at `https://<your site>/api/version`
(public, no secrets), so an agency looking after several churches can check
them all from a script.

From a checkout, `npm run update:check` compares the copy with the template:

```
npm run update:check                                      # against the `upstream` git remote
npm run update:check -- --url https://church.example.org  # also read that site's /api/version
npm run update:check -- --strict                          # exit 1 when behind (CI)
```

It needs a remote named `upstream` that points at the template repository:

```
git remote add upstream https://github.com/KingdomLab-team/church-system.git
```

## The update procedure

1. **Back up first.** `npm run backup` (see [`BACKUPS.md`](BACKUPS.md)).
2. **Fetch and merge.**
   ```
   git fetch upstream
   git merge upstream/main
   ```
   Conflicts, if any, are almost always in one of three generated files.
   Never resolve those by hand:
   - `src/routeTree.gen.ts`: delete it and run `npm run build`; it regenerates.
   - `src/integrations/supabase/types.ts`: run `npm run db:types` after the migrations below.
   - `package-lock.json`: take the template's version, then `npm ci`.
3. **Run the gates.**
   ```
   npm ci
   npm run db:verify      # applies every migration to a throwaway database and runs the RLS tests
   npm run typecheck && npm run lint && npm test && npm run build
   ```
4. **Apply new migrations to the church's database.**
   ```
   supabase link --project-ref <the church's project ref>
   supabase db push
   ```
   `update:check` lists the migrations the template added since your last
   update, so you know what to expect. Migrations are additive; they never
   drop church data.
5. **Deploy.** Push to the branch your host deploys from (usually `main`).
   Vercel builds and deploys it.
6. **Check** Admin → Settings → Ownership shows the new version, and skim the
   template's release notes for any new manual setup (a new cron job, a new
   integration key).

## One-off repair: the duplicated 2026-09-16 migration

Two migrations once shared the version `20260916000000`:
`drop_site_previews` and `event_registrations`. Supabase tracks applied
migrations by version, not by filename, so a database that applied both
recorded the version once. `event_registrations` has been renumbered to
`20260916000001` to fix that.

**A fresh install needs nothing.** Both files apply in the same order they
always did.

**An install that already applied the old pair** will see Supabase try to run
`20260916000001_event_registrations.sql` again, because that version is not in
its history. The file is not idempotent, so let the CLI record it as applied
without re-running it:

```bash
supabase migration repair --status applied 20260916000001
```

Then `supabase db push` as usual. Confirm the tables are intact before and
after: `event_registrations`, `event_registration_settings`,
`event_ticket_types` and `event_registration_holds` should all still be there
with their rows.

## Keeping customisations out of the way

Everything a church adds should live in **`src/custom/`** and
**`src/routes/custom/`**. The template never touches those paths, so merges
there are always clean. `src/custom/README.md` describes the hooks: extra
admin links, Settings tabs, app tabs, More-menu rows and custom pages, all
registered from `src/custom/index.ts`. Church-specific tables go in
migrations named after the church (`<timestamp>_<church>_<thing>.sql`),
which sort alongside template migrations without colliding.

Editing shared files is allowed, but each edit is a merge you own forever.
When a change would be useful to every church, contribute it upstream
instead and let the next update bring it back.

## Version numbers

`package.json` `version` is the template version. It is bumped in the
template with every release that a church should pull; the build injects it
into the app (`src/lib/version.ts`) alongside the commit and build time.
Church copies should not bump it themselves; if a church wants to track its
own customisation revision, use a setting or a comment in `src/custom/`.
