# Backups

Supabase keeps its own daily backups on paid plans, but they live inside the
same account as the data. An independent, encrypted copy the church controls
is cheap insurance against account loss, a bad migration, or a dispute.

`npm run backup` writes one:

```
backups/2026-09-12T14-00-00/
  db.sql.gz.enc            # full pg_dump, gzip, AES-256-GCM
  storage/<bucket>/...enc  # every file in every storage bucket (site-assets, people-photos, ...)
  manifest.json            # sizes and checksums
```

## Setup

You need `pg_dump` (the `postgresql-client` package) and four environment
variables, best kept in a `.env.backup` file that is never committed:

| Variable                    | Where to find it                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_DB_URL`           | Supabase → Project Settings → Database → Connection string (URI, direct)                                                    |
| `SUPABASE_URL`              | Supabase → Project Settings → API → Project URL                                                                             |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → service_role                                                                            |
| `BACKUP_PASSPHRASE`         | Make one up: 24+ random characters. **Without it the backup is unreadable.** Keep it somewhere other than with the backups. |

```
set -a; . ./.env.backup; set +a
npm run backup                          # writes backups/<timestamp>/
npm run backup -- --out /mnt/nas/church # somewhere else
npm run backup -- --no-storage          # database only
```

`backups/` is git-ignored.

## Scheduling

Any machine that can run Node and reach the internet will do: a church
laptop, a small VPS, or a GitHub Actions workflow with the four variables as
repository secrets and an upload step to the church's cloud drive. A weekly
cadence is enough for most churches; daily during a busy season. Keep at
least the last four and one from each of the last twelve months.

Example cron entry (Sundays at 03:00):

```
0 3 * * 0  cd /srv/church && set -a && . ./.env.backup && set +a && npm run backup -- --out /srv/backups >> /var/log/church-backup.log 2>&1
```

## Restoring

Decrypt the dump next to the encrypted file, then load it into a fresh
Supabase project (or a local Postgres for inspection):

```
BACKUP_PASSPHRASE=... npm run backup -- --decrypt backups/<ts>/db.sql.gz.enc
psql "<new project connection string>" -f backups/<ts>/db.sql
```

Storage files go back with:

```
BACKUP_PASSPHRASE=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  npm run backup -- --upload-storage backups/<ts>/storage
```

Auth users are part of the dump (the `auth` schema), so logins carry over
when restoring into a project with the same JWT secret; into a brand-new
project, people use "Forgot password" once.

## Drills

Restore a backup into a throwaway project at least once a year and open the
admin. A backup that has never been restored is a hope, not a backup. After
a handoff (see [`HANDOFF.md`](HANDOFF.md)), rotate `BACKUP_PASSPHRASE` and
take a fresh backup, since the old owner may hold earlier ones.
