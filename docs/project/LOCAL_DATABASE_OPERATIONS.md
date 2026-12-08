# Local PostgreSQL operations

VORNIX runs its development database on `127.0.0.1:55432` in `.local-vornix/postgres`. The app runners and database commands force the local URL; they do not migrate or back up the remote URL that may be present in a developer `.env` file.

## Start and migrate

- `pnpm.cmd db:local:start` starts the local PostgreSQL service without resetting its data.
- `pnpm.cmd db:local:migrate` applies pending Prisma migrations to the local database.
- `pnpm.cmd db:local:status` checks migration status against the local database.
- `pnpm.cmd db:local:stop` stops the service and preserves its data.

## Back up and verify

- `pnpm.cmd db:local:backup` writes a PostgreSQL custom-format archive under `.local-vornix/backups/` and checks that PostgreSQL can read its archive index.
- `pnpm.cmd db:local:backup:verify` restores the newest archive into a uniquely named temporary database on the local PostgreSQL instance, checks the restored schema, and drops that temporary database.
- To verify a specific archive, pass its path after the command.

Backups may contain account and customer records. They remain in the ignored local data directory and must not be committed or uploaded. Restore verification does not alter the working `vornix_dev` database.
