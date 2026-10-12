# CLAUDE.md

Read `AGENTS.md` first; it is the source of truth for working in this repo.

Claude Code extras:

- `/setup` walks a church (or an agency) through standing up a new install,
  doing every step that can be done from the terminal or an API and handing
  the person the short list that cannot. It follows `agents/setup-runbook.md`.
- `/update` pulls the latest template into this copy safely
  (`docs/UPDATING.md`).

Before saying a task is done: `npm run typecheck && npm run lint && npm test`.
