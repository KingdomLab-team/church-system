# Owning this platform

You own this website and church management system. Not a subscription to it,
the actual thing: the code, the database, the domain, the accounts it runs on.
Nobody else can switch it off, raise your price, or change it without you.

This page is the front door. It is written for the person at your church who
looks after the computers, whether that is a staff member, a volunteer, or
somebody you hire by the hour. You do not need to be a programmer to read it.

If you only do one thing today: open **Admin → Settings → Diagnostics**. That
screen checks everything this site depends on and tells you in plain words what
to do about anything that is wrong. It is the first place to look, always.

---

## Your first week

Work down this list once. It takes about an hour.

1. **Make sure you can get in without anyone's help.** You need the login for:
   your own admin account here, the Supabase project (the database), the hosting
   account (usually Vercel), the domain registrar, and the email/SMS/payment
   accounts you use. Put them somewhere your church will still have access to in
   five years: a shared password manager, not one person's laptop.
   → [`HANDOFF.md`](HANDOFF.md) lists exactly what should have been handed over.

2. **Open Diagnostics and clear anything red.**
   **Admin → Settings → Diagnostics.** Every line that is not green says what to
   do. Work through them. Ask for help only on what is left.

3. **Check the scheduler is running.**
   **Admin → Settings → Scheduler.** It should say the automatic run called in
   within the last hour. If it has never called in, reminders, scheduled
   announcements and expiry warnings are not sending.
   → [`ONBOARDING.md`](ONBOARDING.md), step 5d.

4. **Set your time zone.**
   **Admin → Settings → Church Info → Time zone.** Everything scheduled follows
   this clock. It defaults to US Eastern.

5. **Take a backup and prove you can restore it.**
   A backup you have never restored is not a backup. Do the restore drill once,
   now, while nothing is on fire.
   → [`BACKUPS.md`](BACKUPS.md).

6. **Write down who does what.** Who checks Diagnostics monthly? Who has the
   passwords? Who do you call? One page, in your own filing.

---

## The routine

| How often | What                                           | Where                          |
| --------- | ---------------------------------------------- | ------------------------------ |
| Weekly    | Glance at **Diagnostics**; clear anything red  | Admin → Settings → Diagnostics |
| Weekly    | Glance at **Scheduler** for failed jobs        | Admin → Settings → Scheduler   |
| Monthly   | Check a backup actually exists and is readable | [`BACKUPS.md`](BACKUPS.md)     |
| Quarterly | Check for a template update                    | [`UPDATING.md`](UPDATING.md)   |
| Yearly    | Rotate the keys of anyone who has left         | [`HANDOFF.md`](HANDOFF.md)     |

---

## The other documents, in the order you will need them

| Document                                                                 | What it is for                                                                                                                     |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| [`ONBOARDING.md`](ONBOARDING.md)                                         | Setting the site up the first time, step by step. Written for a non-technical person. Go here when something was never configured. |
| [`CHURCH_APP_GUIDE.md`](CHURCH_APP_GUIDE.md)                             | Launching the church app to your congregation: what to say, what to expect.                                                        |
| [`BACKUPS.md`](BACKUPS.md)                                               | Taking encrypted backups, scheduling them, and restoring one. Read before you need it.                                             |
| [`UPDATING.md`](UPDATING.md)                                             | Taking a newer version of the platform without losing your church's customizations.                                                |
| [`DB_VERIFICATION.md`](DB_VERIFICATION.md)                               | For a developer: running the database migrations and the security tests locally before touching your live site.                    |
| [`MIGRATING_FROM_PLANNING_CENTER.md`](MIGRATING_FROM_PLANNING_CENTER.md) | Bringing people, giving and groups across from Planning Center.                                                                    |
| [`HANDOFF.md`](HANDOFF.md)                                               | The checklist for taking ownership: which accounts, which keys, what to rotate.                                                    |
| [`DEMO_DATA.md`](DEMO_DATA.md)                                           | The fictional demo church used for training. It refuses to load onto a real site.                                                  |
| [`security-auth-model.md`](security-auth-model.md)                       | For a developer: who can see what, and how that is enforced.                                                                       |

---

## What runs where

Four accounts, and that is the whole system:

- **Your code**: a Git repository (usually GitHub). This is the actual product.
- **Hosting**: usually Vercel. Watches the repository and publishes the site.
  You can move this; the site is a standard Node application.
- **Database, logins and files**: Supabase. Your people, giving, check-in
  records and uploads all live here. This is the one to back up.
- **Your domain**: wherever you bought it, pointed at the hosting.

Everything else (email, text messages, card payments, the AI assistant) is
optional and configured inside the product at **Admin → Settings → Integrations**
using your church's own accounts. Money goes straight from your givers to your
Stripe account; it never passes through anyone else.

---

## When something is wrong

1. **Diagnostics.** Admin → Settings → Diagnostics. Read every line.
2. **Is it everything, or one thing?** If the whole site is down, check the
   hosting account and whether your Supabase project has been paused (free
   projects pause after inactivity; resuming is one click).
3. **Did something change just before it broke?** A deploy, a setting, a key
   that expired. Almost every failure has an obvious "just before".
4. **Nothing scheduled is sending?** That is the cron. See the Scheduler panel.
5. **Nothing is emailing?** Diagnostics shows the email queue and how much mail
   could not be delivered. The usual cause is a sending domain that was never
   verified.
6. **Still stuck?** Open the project in an AI assistant (Claude Code, Cursor,
   or similar; it reads [`../AGENTS.md`](../AGENTS.md) on its own) and
   describe what you see. It has every guide in this folder and can run the
   same checks a developer would. Any competent web developer can work on
   this too: give them this page, [`DB_VERIFICATION.md`](DB_VERIFICATION.md)
   and [`security-auth-model.md`](security-auth-model.md). The code is
   ordinary TypeScript and PostgreSQL, with no proprietary framework.
7. **Think the platform itself is broken?** Open an issue at
   https://github.com/KingdomLab-team/church-system/issues.
   This project is free and community-maintained; there is no support desk.
   If you would rather have it set up for you, Kingdom Lab does that for a
   one-time fee (optional): https://www.kingdomlab.io/church-setup
   To learn to run it yourself with help, there is a free community with
   a course on this setup, also optional: https://www.kingdomlab.io/community

---

## Hiring someone to work on it

You are allowed to. It is your code. A few things to tell them:

- Read [`UPDATING.md`](UPDATING.md) first. Church-specific changes belong in
  `src/custom/`, which survives template updates. Changes made anywhere else
  will fight with every future update.
- Run `npm run db:verify` before and after any database change. It applies every
  migration to a scratch database and runs the security tests.
- Never add a column that mixes one church's data with another's. This install
  is yours alone, by design.

---

## License

This software is published under the **MIT License** (the `LICENSE` file at
the top of this repository). In plain words: your church may use, change,
host, and share it freely, for any purpose, forever, at no cost. The only
condition is that the copyright notice stays in the `LICENSE` file. There is
no agreement to sign, no subscription, and nobody to ask.

It also comes with no warranty. You run it, you own the results. That is the
trade every open-source project makes, and it is why the "Your first week"
list above starts with backups.
