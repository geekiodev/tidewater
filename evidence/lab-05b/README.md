# Lab 5b: timed restore of the hosted staging database

Run Dec 17, 2026. All times are UTC. A dump of the hosted `tidewater-staging` database was restored into a new, separate, empty Supabase project and compared with staging using the Lab 5 queries. Targets are Lab 5's, set on Nov 11 before any drill ([`targets.md`](../lab-05/targets.md)).

## Result

| Target | Measured | Verdict |
| --- | --- | --- |
| **RTO 4 hours** | **14.1 s** from the first restore statement until every check matched (12.4 s of it the restore itself) | Within target, and within Lab 5's 30-minute allowance for the technical part |
| **RPO 24 hours** | Dump **2.08 hours** old when the restore began | Within target for this one manual export. **Not yet met as a routine:** nothing takes a backup every day |

| Check | Staging | Restored | Match |
| --- | --- | --- | --- |
| Tables in `public` and `private` | 9 | 9 | yes |
| Row counts, every table in the dump | 44 | 44 | 44 of 44 |
| Contents of the Tidewater tables (md5) | 9 | 9 | 9 of 9 |
| RLS flags | 9 | 9 | yes |
| Policies | 20 | 20 | yes |
| Triggers | 4 | 4 | yes |
| Functions | 13 | 13 | yes |
| Table grants | 25 | 25 | yes |

## Timeline

| Time | Step | By |
| --- | --- | --- |
| 10:04:22 to 10:04:47 | `supabase db dump` of roles, schema, `auth` schema and data, to a folder outside the repo (25 s) | Owner |
| 11:29 to 11:30 | Restore script rehearsed between two throwaway local databases | Agent |
| before 12:09 | New project created: Free plan, us-east-2, left empty | Owner |
| 12:09:27 | Clock starts: restore begins, in one transaction | Owner, running the agent's script |
| 12:09:39 | Restore finished | |
| 12:09:41 | Every check matches; clock stops | |

From the start of the export to the last check took 2 h 5 min, including writing and rehearsing the script, creating the project and waiting in between.

## How

- [`hosted-restore.sh`](../../labs/05-restore-drill/hosted-restore.sh) restores and compares. The owner ran it and typed both database passwords at hidden prompts; the agent never had them. Staging was only read, in read-only transactions, just before the clock started.
- Staging and the restore project both ran PostgreSQL 17.12.
- The comparison uses Lab 5's `checksums.sql` and `structure.sql` unchanged. `counts-hosted.sql` is `counts.sql` for a role that isn't a superuser.
- In the rehearsal, turning off RLS on one table and adding one grant made the checks fail, as they should.

## What a plain dump and restore would have missed

Anyone restoring Tidewater needs these four. The script handles the first three.

1. **The sign-up trigger.** `on_auth_user_created` sits on `auth.users`, which the standard schema dump leaves out. Without it, the workspace a new user names at sign-up is never created. It was taken from a separate dump of the `auth` schema.
2. **Default grants.** A new project can grant its API roles access to every new table. Those defaults are removed before the schema is loaded, so the restored grants are the dump's own.
3. **One platform-only grant.** `roles.sql` contains `GRANT SET ON PARAMETER "log_min_messages"`, which `postgres` isn't allowed to run. It was skipped. Empty `COPY` blocks were skipped too, since they hold no rows.
4. **Migration history.** `supabase_migrations.schema_migrations` (5 rows on staging) isn't in the dump and is the one table that differs. The schema those migrations create is there, but before the next `supabase db push` the five would have to be marked as applied with `supabase migration repair`.

## What this doesn't show

- **The app wasn't pointed at the restored project.** The RTO runs until the app serves the restored data, so new keys, Auth settings and Vercel variables come on top of the 14.1 s. They aren't in a database dump.
- **A small database.** Staging holds one test user and one workspace. The time says the procedure works, not how long real data would take.
- **No backup schedule.** The dump was made by hand for this drill. The nightly encrypted backup is separate work, due Dec 20.

So the Gate 2 item for DATA-001 and DATA-002 stays open for backup frequency; its restore, comparison and timing parts are done.

## Files

| File | What |
| --- | --- |
| `export-times.txt` | Start and end of the export |
| `restore-log.txt` | The run, as printed |
| `counts-compared.tsv`, `counts-*.tsv` | Row counts per table |
| `checksums-*.tsv` | md5 per Tidewater table |
| `structure-*.tsv` | RLS, policies, triggers, functions, grants |

No file holds row contents, an email address or a credential. The dump is not kept here: it contains a test user's email and password hash, and the owner deletes it, with the restore project, after the drill.
