# Postgres setup

`migrations/` defines the tables, `sql/app-role-grants.sql` the app's permissions, and `src/lib/postgres.ts` the
connection. `npm run test:postgres` tests all three on a throwaway database.

## Homebrew on macOS

Use this instead of `docker compose up -d --wait postgres`.

```sh
brew install postgresql@17
brew services start postgresql@17
"$(brew --prefix postgresql@17)/bin/psql" -d postgres --set ON_ERROR_STOP=1 \
  -c "ALTER SYSTEM SET listen_addresses = '127.0.0.1'"
brew services restart postgresql@17
until "$(brew --prefix postgresql@17)/bin/pg_isready" -h 127.0.0.1; do sleep 1; done
"$(brew --prefix postgresql@17)/bin/createdb" -h 127.0.0.1 -p 5432 drillmap
```

In `.env.local`, set `DATABASE_URL=postgresql://<your macOS username>@127.0.0.1:5432/drillmap`. The tests need this
login's administration rights, because they create and drop databases and roles.

## Scripts

- `db:migrate`, `make-admin`, and `test:postgres` read `DATABASE_URL` from the shell, not from `.env.local`.
- Run `node --import tsx scripts/<name>.mts` from the repository root. From another folder, a script that loads
  `src/lib/postgres.ts` fails with a misleading "Client Component" error.
- `scripts/copyDatabaseHosts.json` holds exact copy-site hosts only: no wildcard, provider suffix, or real-site host.

## Migrations

- Add a numbered SQL file and a journal entry in `migrations/meta/_journal.json` with a later `when`.
- Grant the app role its rights on a new table in `sql/app-role-grants.sql`.
- [Release migrations](runbooks/release-migrations.md) applies them to the copy and the real site.

## Create the app role

Run `sql/app-role.sql`, then `sql/app-role-grants.sql`, as the database owner. On Neon, create the role with this SQL and
not in the console: Neon gives console-made roles its administration role, `neon_superuser`.

```sh
psql "$DATABASE_URL" --set ON_ERROR_STOP=1 --file=sql/app-role.sql
psql "$DATABASE_URL" --set ON_ERROR_STOP=1 --file=sql/app-role-grants.sql
```

The role starts with no password. Set a random one of 32 characters or more with `\password drillmap_app` in `psql`.
Never put it in a file, an issue, or a chat.

## Check the Neon copy

Run `npm run db:check-copy` with the app login in `DATABASE_URL`. The owner enters that value outside any chat. Change
Neon's `sslmode=require` to `sslmode=verify-full` first. The check rolls back every record it writes. Record the date and
its output.
