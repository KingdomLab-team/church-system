# Demo data

`supabase/seed.demo.sql` fills an empty instance with a complete, fictional
church ("Grace Community Church" in Franklin, Tennessee) so a demo looks
lived-in: 24 people with app logins across 14 households, 14 children, 12
connect-card visitors, six groups with rosters and twelve weeks of attendance,
a term of events, a twelve-sermon archive, three ministries with volunteer
slots and sign-ups, eighteen months of giving across four funds plus a capital
campaign with pledges, 26 Sundays of children's check-in history, announcements,
a follow-up workflow with cards in flight, and two custom fields.

Everything is obviously fake: `@gracecommunity.example.org` addresses,
`(615) 555-01xx` phone numbers (a reserved fictional range), streets named
"Fictional Way", and placeholder sermon video ids.

## Loading it

```
supabase db query --linked --file supabase/seed.demo.sql
```

or, against any Postgres connection string:

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.demo.sql
```

Run it again at any time to reset the demo to a known state: every row it
created is deleted and recreated. The demo logins have no password; create
your own account on the demo site and claim owner access
(`docs/ONBOARDING.md` step 6a) to look around as staff.

## It never runs on a real church

- Nothing loads it automatically: it is not referenced by `config.toml`, by
  `supabase db reset`, by the verification harness (except the opt-in flag
  below) or by any npm script.
- It refuses to run on a database that has completed onboarding unless that
  database already carries the `demo.instance = true` setting, which only this
  file sets. A real church can therefore never be overwritten by accident.
- Every row it creates is tagged (`source_system = 'demo'`, or an id starting
  with `d0000000-`), so it can be removed again in one transaction: the
  "reset" block at the top of the file is exactly that removal.

## Keeping it valid

`npm run db:verify -- --seed-demo` loads the seed twice on the throwaway
verification database after the RLS tests, so schema changes that would break
it are caught before merge. Run it whenever you change a table the seed fills.
