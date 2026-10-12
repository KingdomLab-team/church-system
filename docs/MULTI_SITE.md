# Multi-site campuses

For a church with more than one location. If your church meets in one place,
this whole document is irrelevant to you — and so is the feature. With it
switched off, nothing about campuses appears anywhere in the product.

---

## What a campus is, and what it is not

A campus is an **optional label** on your church's own data. Your north campus
and your south campus share one people database, one giving history, one set of
staff accounts and one website. Nothing is split apart.

That means:

- **You have one church, not two.** A person is a person, not a north person.
  Giving is the church's giving. Reports cover the whole church unless you ask
  them not to.
- **Anything you do not label is church-wide.** An event with no campus shows at
  every campus. That is the default, and it stays the default.

This is deliberate. Genuinely separating two churches means two installations —
which is how this product is sold anyway, one per church.

---

## Turning it on

**Settings → Modules & Plan → Multi-site campuses.** It is a separate tier and
is off by default.

Then **Settings → Campuses**, and add your locations. Each campus can have:

- its own **address** and **contact details**;
- its own **service times** — leave blank to use the church's;
- its own **time zone** — leave as "Same as the church" unless a campus really
  is in another zone.

**Nothing changes until you have at least two campuses.** One campus is not
multi-site, and a chooser with one option is just clutter, so the switcher and
the pickers stay hidden until there are two.

---

## What can belong to a campus

Events · volunteer opportunities · check-in rooms and check-in sessions ·
groups · announcements · forms · service plans and worship teams · event
registrations · a person's home campus.

**Giving is deliberately different.** A gift can be _attributed_ to a campus so
you can report giving by campus — churches need that — but the attribution never
decides who may see the gift. Giving stays church-wide, and a campus-scoped
staff member's access to it is exactly what it was.

**Leave it blank to mean church-wide.** The all-church picnic, the church-wide
announcement, the nursery everybody uses: leave the campus empty and they belong
to everybody.

---

## The campus switcher

Once you have two campuses, a switcher appears at the top of the admin sidebar.
It filters every scoped list to what you have selected.

Two things worth knowing:

- **Church-wide rows always show**, whatever you have selected. Selecting North
  does not hide the church picnic, because the picnic is North's too.
- **Anything you create while one campus is selected belongs to that campus.**
  Create it with "All campuses" selected and it is church-wide. This is usually
  what you want, but check the campus field if it matters.

---

## Staff who work at one campus

**Settings → Campuses → Who works at which campus.**

There are exactly **two** cases, on purpose:

1. **Every campus** — tick nothing. This is the default for everybody.
2. **An explicit list** — tick the campuses they work at.

Somebody limited to the north campus:

- sees north's events, groups, rooms, announcements and volunteer slots;
- **cannot see** south's, at all — this is enforced by the database, not by
  hiding buttons;
- **still sees everything church-wide**, because church-wide means everybody;
- cannot change their own campus access, or anybody else's. Only an
  administrator can.

There is no permission matrix and there is not going to be one. "Which campuses"
and "what role" are separate questions, and combining them into a grid is how
permission systems become impossible to reason about.

---

## What your congregation sees

On the public site and in the app, a member picks their campus once and it is
remembered. Their events, groups and service times filter to their campus —
**plus everything church-wide**.

Unlike staff, a member can always switch to "All campuses". Somebody who attends
the north campus may well want to see what is happening at the south one, and
hiding half the church's life behind a choice they made months ago would be
wrong.

Children's check-in is per campus: rooms belong to a campus, and a check-in
records which campus it happened at.

---

## Moving an existing church onto campuses

You do not have to migrate anything. Turning multi-site on changes nothing about
your existing data: every existing event, group and room has no campus, which
means church-wide, which means everybody sees it exactly as before.

Work through it at whatever pace suits you:

1. Add your campuses.
2. Label the things that genuinely differ — usually service times, check-in
   rooms, and the events that only happen at one location.
3. Leave everything else alone. Church-wide is the right answer more often than
   people expect.
4. Scope staff last, once the labels are right. Scoping somebody before their
   campus's data is labelled makes their screens look empty.

---

## Turning it off again

Switch the tier off and the switcher, the pickers and every campus column
disappear. **Your data is untouched** — the labels stay in the database, ready
if you turn it back on.

Deleting a campus does **not** delete its data either. Its events, groups and
rooms become church-wide rather than disappearing. A church closing a campus
still needs its history.

---

## If something looks wrong

- **A staff member says a screen is empty.** They are probably scoped to a
  campus whose data has not been labelled yet. Either label it, or give them
  all-campus access by unticking every campus.
- **The switcher is not there.** You need the tier on _and_ at least two active
  campuses.
- **Somebody can see a campus they should not.** Check
  **Settings → Campuses → Who works at which campus**. Remember that ticking
  nothing means every campus, not no campuses.
- **A church-wide item is showing at a campus.** That is correct, and it is the
  design. If it should only be at one campus, set its campus.
