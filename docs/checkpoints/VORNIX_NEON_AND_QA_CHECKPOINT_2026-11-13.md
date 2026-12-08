# VORNIX Neon and QA checkpoint

- **Date:** 2026-11-13
- **Scope:** Neon development setup, official Neon tools, browser verification, and current blockers
- **App:** `http://127.0.0.1:3000`

## Database

- Neon CLI OAuth is active. The existing Neon project and `development` branch were reused; existing `neon.ts` and `.neon` configuration were preserved.
- `.env.local` now selects `VORNIX_DATABASE_MODE=neon`, `NEON_BRANCH=development`, a pooled TLS app URL, and a direct TLS migration URL. SMTP and authentication environment values were preserved; no credential values are recorded here.
- A copy-on-write branch named `vornix-pre-migration-20261113` was created before migrations and was listed as ready, expiring 2026-11-20.
- Five additive Prisma migrations are current on Neon `development` and local PostgreSQL. Neon `production` was not modified.
- Neon development counts: 26 products, 0 published products, 41 stages; 0 users, MT5 accounts, snapshots, OTP records, and email outbox entries.

## Neon skills and MCP

- Fetched `https://neon.com/.well-known/agent-skills/neon/SKILL.md` and verified the project copy.
- Installed project-level skills under `.agents/skills/` and recorded their sources in `skills-lock.json`.
- Added project-level `.codex/config.toml` with the Neon MCP server using OAuth, read-only mode, selected branches/schema/query/docs categories, and the existing Neon project pin. The global Codex configuration was not edited and no Neon API key was written to the project.
- `neon skills update -y` reports all skills current, but `neon skills status` still marks the seven materialized project skills `outdated`. MCP availability still requires a Codex reload and OAuth handshake.

## Checks and browser review

- TypeScript, Prisma validation, lint, production build, dependency audit, peer check, local/Neon migration status, and 110 unit tests passed.
- Production build generated 71 routes.
- Playwright passed all 21 tests across desktop Chrome, mobile Chrome, and desktop Firefox. SMTP was disabled in the E2E server; no test email or customer record was created.
- Homepage, catalogue, registration, login, and customer dashboard were checked through the local browser test surface. The public catalogue correctly showed its empty state on eight repeated reads after one initial transient error. Fresh E2E contexts confirmed that unauthenticated customer and admin routes redirect to sign-in; the separate manual Playwright context already held a customer session.
- Gmail SMTP transport authentication passed. One signup OTP was sent to a temporary QA alias and the app confirmed the send path; its inbox code could not be read, and the pending OTP record was deleted. No customer was created.
- The app is running locally. Opera's existing window was minimized; CUA could not activate it. The launch attempt opened an additional blank Speed Dial window, also minimized, while leaving the existing WhatsApp tab untouched. Automatic command review rejected the separate URL-launch command.

## Remaining work

- The owner must create the first administrator; no identity or password was invented.
- Complete one real OTP signup/login/recovery test with the authorized mailbox.
- Visually review signed-in admin workflows and verify the local MT5 agent against an authorized demo account.
- Approve program economics, trading-day boundaries, loss/reset formulas, progression, legal/compliance, and operational terms before publishing offers or enabling risk outcomes.
- Checkout, payment processing, reward transfers, live capital, and public launch remain outside the approved operating model.

See [the current QA report](../project/QA_REPORT.md) and [the implementation status](../../IMPLEMENTATION_STATUS.md) for the complete evidence and project limits.
