# Contributing

Thank you for helping every church that runs this platform. This page is
short on purpose.

## First: is this change for every church, or just yours?

- **Just your church** (your logo, an extra page, a custom report): it
  belongs in your own copy, in `src/custom/` and `src/routes/custom/`. See
  `agents/customizing.md`. Please do not open a pull request for it.
- **Every church** (a bug fix, a clearer doc, a feature most churches want):
  read on.

## Bugs

Open an issue using the bug template. Include your template version (Admin →
Settings → Ownership, or `/api/version`), what you did, what happened, and
what you expected. A screenshot helps. If it might be a security problem, do
**not** open an issue; see `SECURITY.md`.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Make the change. Keep it focused; one topic per pull request.
3. Run the gates. All must pass:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run build
   npm run db:verify   # only if you touched supabase/ (needs Docker)
   ```
4. Update the docs the change affects, and add a line to `CHANGELOG.md`
   under the unreleased version if a church would need to know.
5. Open the pull request; the template will ask for the checklist.

## Rules that keep every church's copy working

- **Migrations are additive and idempotent.** They run on many independent
  databases and are never rolled back. `if not exists`, `if exists`, never
  drop or rename a column that holds church data.
- **Every table has row-level security** and a test in `supabase/tests/`.
- **No new `any`.** Use the generated types (`npm run db:types`).
- **Generated files are regenerated, not edited:** `src/routeTree.gen.ts`,
  `src/integrations/supabase/types.ts`.
- **No secrets, ever,** in code, tests, fixtures, or docs.
- **Plain language in user-facing copy.** No em dashes; a period, comma, or
  colon instead.

## Working with an AI assistant

Most contributors use one. `AGENTS.md` tells it the rules above; point it at
that file and it will follow them.

## License

By contributing you agree that your contribution is licensed under the MIT
License in `LICENSE`.
