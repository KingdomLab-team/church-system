# Worship service planning

For the worship pastor, the tech lead, and whoever schedules volunteers. Written
for church staff, not for developers.

This is the part of the system that replaces Planning Center Services: the songs
you sing, the order of each service, and who is playing what on which Sunday.

Turn it on or off under **Settings → Modules & Plan → Worship service planning**.
When it is off, none of this appears anywhere.

---

## The five-minute version

1. **Settings → Services → Teams & positions.** Make a team (Worship, Tech) and
   the positions in it (Worship Leader, Drums, Sound). Add people to the team.
   Mark one person on each team as its **leader**.
2. **Song Library.** Add the songs you sing, with the CCLI number. Add an
   arrangement with the key and tempo. Upload the chord chart.
3. **Services → Plans → New plan.** Give it a date, then build the order of
   service. Drag items to reorder; the running time updates as you go.
4. **Services → Scheduling matrix.** Positions down the side, Sundays across the
   top. Click **Schedule** on any empty cell. The person gets a notification and
   accepts or declines from their phone.
5. **Save the plan as a template** once you are happy with the order. Next week,
   start from it instead of retyping.

---

## Who can do what

|                       | Song library                     | Build plans | Schedule people     | Giving & member records |
| --------------------- | -------------------------------- | ----------- | ------------------- | ----------------------- |
| **Admin / staff**     | Yes                              | Yes         | Anyone, any team    | Yes (as before)         |
| **Team leader**       | Yes                              | Yes         | Their own team only | **No**                  |
| **Someone scheduled** | Only songs on their own services | No          | No                  | No                      |
| **Everyone else**     | No                               | No          | No                  | No                      |
| **Not signed in**     | No                               | No          | No                  | No                      |

**A team leader is not a staff member.** Making someone the leader of the Tech
team lets them schedule Sound and Video and edit the order of service. It gives
them no access at all to giving, contact records, or anybody's personal data.
That is enforced by the database, not just by hiding buttons.

**Somebody scheduled to serve** sees the services they are on and nothing else.
They cannot see next month's plan until they are scheduled on it.

---

## Songs, keys and charts

**There is no chord transposition, on purpose.** You store a chart per key. If
you play a song in G and sometimes in A, upload two charts and label the key on
each. Software that transposes charts gets it subtly wrong — a wrong accidental,
a mangled slash chord — and a wrong chart on a Sunday morning is worse than no
chart at all.

**Arrangements** hold the key, tempo, meter and the **section order** the band
plays (Verse 1, Chorus, Verse 2, Chorus, Bridge, Chorus). A service item can
point at a specific arrangement and override the key for that Sunday.

**Uploaded files are private.** Chord charts, lead sheets and rehearsal tracks
are licensed music, so they are not stored where the public web can reach them.
They are handed out as links that expire after an hour, and only to people who
are either staff, a team leader, or scheduled on a service that uses that song.
Nobody else can open them, including other church members.

---

## Scheduling, accepting and declining

Scheduling somebody sends them a notification. They open **More → My schedule**
in the church app and tap **Yes, I can** or **Not this time**. Staff see who has
not answered yet in the matrix and on the plan.

- A **grey clock** means they have not replied.
- A **tick** means they accepted.
- A **red cell** means somebody declined and nobody has replaced them. That is
  worse than an empty cell, so it is coloured differently.

**Blockout dates.** Anyone can add the dates they are away, from the app. If you
schedule somebody who has blocked out that date, you get a warning **before** you
commit — with the reason they gave — and you can still go ahead if you know
better. It never silently refuses.

**Reminders** go out through the same scheduler that sends everything else:
people who have not replied get chased while there is still time to find someone
else, and people who accepted get a reminder the day before. Both honour each
person's notification preferences, and neither sends twice in a day.

---

## Plan templates

Churches repeat the same order of service most weeks, and retyping it is the
single most common reason people stay in Planning Center.

- **Save a plan as a template**: open a plan, use **Copy**, tick _Save as a
  template_.
- **Start from a template**: on the Plans tab, press **Start a plan from this**
  and give it a date.

Copying a plan copies the **order of service only** — never who was scheduled.
Last month's volunteers have not agreed to serve again, and pre-filling their
names would mean somebody turns up expecting them.

---

## The CCLI report

**Services → CCLI report.** Pick a date range, press **Run report**, and export
the CSV. It lists every song used in a dated service plan in that range with its
CCLI number, author and the dates it was sung.

Two things worth knowing about the number it gives you:

- A song used **twice in one service** counts **once for that date**. That is
  what CCLI asks for.
- Templates and plans with no date are not counted.

If a song shows **"missing — add it to the song"** in the CCLI number column, open
the song in the library and fill it in. The report is only as good as the song
records behind it.

---

## What this deliberately does not do

- **Transpose chord charts.** See above.
- **Rehearsal scheduling as a separate thing.** A rehearsal is a service plan
  with its own date; make a service type called Rehearsal if it helps.
- **Replace the volunteer sign-up screen.** Serve (in the app) is for one-off
  opportunities anyone can sign themselves up for. Services is for named
  positions somebody schedules you into. They are different jobs and both exist.

---

## If something looks wrong

- **Somebody says they were never asked.** Check **Settings → Diagnostics**:
  push notifications need to be set up, and the person needs to have allowed
  them on their phone. They can always see it in the app regardless.
- **Reminders are not going out.** Check **Settings → Scheduler**. If the
  automatic run has not called in, nothing scheduled is sending — see
  `docs/ONBOARDING.md`, step 5d.
- **A team leader cannot schedule somebody.** They can only schedule positions
  on their own team. Staff can schedule anyone.
- **Somebody cannot open a chart.** They can only open files for songs on a
  service they are actually scheduled for. That is deliberate: the files are
  licensed music.
