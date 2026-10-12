# Security

This platform holds people's names, contact details, children's check-in
records, and giving history. We take reports seriously.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.** A public
issue tells everyone running this platform about the hole before there is a
fix for it.

Use GitHub's private vulnerability reporting instead: go to the **Security**
tab of this repository and choose **Report a vulnerability**. The report is
visible only to the maintainers until a fix ships, and it gives us a private
thread to ask questions in.

<!-- Maintainers: private vulnerability reporting has to be switched on for
     the repository (Settings → Code security → Private vulnerability
     reporting) or the "Report a vulnerability" button will not appear. -->

Whichever route you use, please include:

- what you found and where (file, route, or screen),
- steps to reproduce,
- what an attacker could do with it,
- your template version (`/api/version`).

You will get an acknowledgement within a few days. We will work with you on a
fix and credit you in the changelog if you would like.

Because every church runs its own copy, a fix is not the end of it: the
advisory and the `CHANGELOG.md` entry are how churches learn they need to
pull an update. Expect both.

## For churches running the platform

- Keep your copy updated (`docs/UPDATING.md`); fixes ship as template
  releases and `CHANGELOG.md` says when one is security related.
- Rotate keys when someone leaves (`docs/HANDOFF.md`).
- Treat database backups as credentials: they contain your integration keys
  (`docs/BACKUPS.md` encrypts them for this reason).
- Run Supabase's built-in security advisors after migrations.

## Scope notes

Each church runs its own isolated Supabase project and deploy. There is no
shared infrastructure operated by this project, so there is nothing central
to report against; reports are about the code in this repository.
