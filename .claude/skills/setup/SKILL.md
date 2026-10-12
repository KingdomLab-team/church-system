---
name: setup
description: Stand up a new church install of this platform. Use when the user says "set this up", "deploy this for my church", "get this running", "onboard a church", or has just cloned the repo and wants it live. Does every step an agent can do (database, hosting, env vars, email hook, owner account, integrations) and hands the person only the steps that need a human (creating free accounts, DNS records).
---

# Setup

Follow `agents/setup-runbook.md` from the top. It is the complete procedure;
this skill only adds how to behave while running it.

1. Read `agents/setup-runbook.md` and `AGENTS.md` in full before doing
   anything.
2. Check `node --version` (20.19+) first; if it is missing, give the one-line
   install from the runbook's fast path, step 0.
3. Ask the intake questions in the runbook's "Before you start" section, all
   at once, and record them with `npm run setup -- answer key=value ...`.
4. Drive `npm run setup` as the runbook's fast path describes: rerun it after
   every stop, relay each `NEEDS YOU` block in plain words, and wait for the
   person only there. Put the site live on `.vercel.app` first; the domain
   comes last. Fall back to the numbered manual steps only for an error the
   script cannot get past.
5. Never claim a step worked unless the script (or the runbook's check for
   that step) says so.
6. Treat every key as a secret: write it to `.env` or pass it to a CLI; never
   echo it into the conversation, a commit, or a log.
7. Finish with the runbook's close-out: what is live, what is left for the
   person, and the one-paragraph "keep going" note. Do not add anything
   salesy beyond that note.
