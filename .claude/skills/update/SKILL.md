---
name: update
description: Pull the latest template release into this church's copy safely. Use when the user says "update the platform", "pull upstream", "get the latest version", or Admin → Settings → Ownership says the install is behind.
---

# Update

Follow `docs/UPDATING.md` exactly. Summary of the order, which matters:

1. `npm run backup` first (see `docs/BACKUPS.md`). Do not skip this.
2. Make sure an `upstream` remote exists and points at the template repo
   (`git remote -v`; add it if missing, URL in `docs/UPDATING.md`).
3. `npm run update:check` to see how far behind the copy is and which
   migrations are new. Read `CHANGELOG.md` for every version in between and
   list any manual steps it names (a renamed route, a new env var).
4. `git fetch upstream && git merge upstream/main`. Resolve conflicts in
   generated files by regenerating, never by hand: delete
   `src/routeTree.gen.ts` and build; `npm run db:types` for the Supabase
   types; take upstream's `package-lock.json` then `npm ci`.
5. Gates: `npm ci && npm run db:verify && npm run typecheck && npm run lint && npm test && npm run build`.
6. `supabase link --project-ref <ref>` then `supabase db push` for the new
   migrations.
7. Push to the branch the host deploys from. Confirm `/api/version` shows
   the new version and Admin → Settings → Diagnostics is green.
8. Do any manual steps the changelog named, and tell the person what
   changed in plain words.
