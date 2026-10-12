## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## Checklist

- [ ] This helps every church, not just mine (church-specific work belongs in `src/custom/`).
- [ ] `npm run typecheck && npm run lint && npm test && npm run build` pass.
- [ ] If `supabase/` changed: migrations are additive and idempotent, RLS is in place, `npm run db:verify` passes.
- [ ] Docs updated where the change affects them; `CHANGELOG.md` has a line if a church would need to know.
- [ ] No secrets, no new `any`, no hand edits to generated files.
