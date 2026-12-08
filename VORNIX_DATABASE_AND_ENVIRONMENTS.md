# VORNIX database and environments

- **Saved application mode:** Neon `development` (`.env.local` was preserved)
- **Current reachability:** Neon `development` is reachable; **11/11 migrations current**
- **Production branch:** untouched
- **Updated:** 2026-11-14

## Environment layout

| App environment | Database | Use |
| --- | --- | --- |
| Saved app configuration | Neon `development` branch | Shared development environment; 17 finalized offers published, no MT5 inventory yet |
| Local development fallback | Project-owned PostgreSQL at `127.0.0.1:55432` | Local-only application and browser-flow verification |
| Production | Neon `production` default branch | Not configured for this app and not used by its scripts |

The web app runs on this Windows machine and binds to loopback. Selecting Neon changes the development database only; it does not deploy the app or alter Neon `production`. Current Neon development counts are: 1 Super Admin, 1 customer, 17 published rulebook offers, 27 active stages, 9 archived legacy products, 0 MT5 accounts, 0 orders, 0 evaluations, and 0 account snapshots. Local PostgreSQL contains 2 customers, 0 administrators, 17 locally published rulebook offers, and no MT5 inventory or orders.

The active database mode is selected by `VORNIX_DATABASE_MODE` in the ignored `.env.local`. In Neon mode, `NEON_BRANCH` must equal `development`; the runtime rejects other Neon branch names. `DATABASE_URL` is a TLS-enabled pooled connection for app queries. `DATABASE_URL_UNPOOLED` is a TLS-enabled direct connection used only by the dedicated migration wrapper. Do not print either connection string.

## Neon migration workflow

1. Review the checked-in files under `prisma/migrations/` and confirm the target branch is `development`.
2. Run `pnpm.cmd db:neon:status` to inspect migration state without writing.
3. Run `pnpm.cmd db:neon:migrate` to apply the checked-in additive migrations. The wrapper enforces Neon mode, development branch name, TLS, and pooled/direct URL roles.
4. Run status again and verify the resulting application data before using the app.

The app startup checks Neon migration status but does not apply migrations automatically. On 2026-11-14, additive migration `20261114190000_discount_codes` was applied to Neon development after inspection; `pnpm.cmd db:neon:status` then confirmed **11/11 migrations current**. Neon `production` was not accessed.

The finalized catalogue was published to Neon development with `node scripts/publish-rulebook-catalogue.mjs --apply --approve-terms`. This guarded action verifies the linked development endpoint and requires all 17 active offers to match the rulebook exactly, with no order/evaluation history. It writes a system audit record per offer and never edits offer terms. Run `pnpm.cmd db:publish:rulebook` first for a dry run. Do not use the publication command for Neon `production`.

Before the latest migration batch, a copy-on-write branch named `vornix-pre-migration-20261113` was created. Neon listed it as ready and scheduled to expire on 2026-11-20. It is a short-lived recovery point, not a substitute for a documented long-term backup or restore policy.

## Local PostgreSQL fallback

Set `VORNIX_DATABASE_MODE=local` in `.env.local` to select the local database. The local wrappers explicitly target `127.0.0.1:55432` and do not reuse a remote URL from `.env`:

```powershell
pnpm.cmd db:local:start
pnpm.cmd db:local:status
pnpm.cmd db:local:migrate
pnpm.cmd db:local:catalogue
pnpm.cmd db:local:backup
pnpm.cmd db:local:backup:verify
```

`db:local:catalogue` publishes the 17 canonical rulebook offers only to the guarded local database. It is idempotent for an exact existing catalogue and stops without changes if existing rows are partial or mismatched. The active app can be started locally without editing `.env.local` by setting `$env:VORNIX_DATABASE_MODE = "local"` before `pnpm.cmd dev`.

`db:local:backup:verify` restores an archive to a temporary local database for validation. Do not use `prisma migrate reset` or `prisma db push` against shared data.

## Credentials and email

Connection strings, SMTP credentials, and authentication keys remain in ignored local environment files. The project docs list variable names only. Gmail uses an App Password through `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_APP_PASSWORD`, and `EMAIL_FROM`. Registration, recovery, and MT5 password reveal use OTP; verified password sign-in does not. Browser tests intentionally blank SMTP and verify fail-closed behavior. A real local signup and customer-order email were not repeated in the latest pass. Lifecycle events use the email outbox and can be retried by an administrator.

## Neon tools in this project

- `neon.ts` and `.neon` are existing project configuration and were preserved.
- The Neon CLI OAuth profile is available on this machine. The project-level `.codex/config.toml` configures the Neon MCP server with read-only branches, schema, querying, and documentation categories, pinned to this Neon project. It stores no Neon API key; Codex may need a reload and OAuth sign-in before the server becomes available.
- `.agents/skills/` contains the project-installed Neon agent skills, and `skills-lock.json` tracks their source. The core `neon` skill was checked against `https://neon.com/.well-known/agent-skills/neon/SKILL.md`.

## Not approved for production

This setup is for development only. Finalized offers are visible on the Neon development branch; checkout, payment processing, reward transfers, live capital, and automated risk progression remain disabled or unapproved. No production database migration or public deployment is authorized by this development configuration.
