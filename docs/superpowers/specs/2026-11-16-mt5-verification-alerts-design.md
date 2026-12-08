# MT5 Inventory Verification Alerts — Design

## Intent

When VORNIX checks a newly registered MT5 demo account, the administrator should see a verified result or a clear failure state and receive one email when the result needs attention.

## Current behavior

The local agent logs into MT5 and submits account identity, demo mode, currency, leverage, and starting balance. VORNIX marks matching demo accounts available and marks mismatched snapshots unhealthy. Agent-reported login and identity failures currently set an error note but leave the account pending; neither failure path sends an administrator email.

## Chosen approach

Keep verification on the existing local MT5 agent and VORNIX server. Reuse the existing email outbox and the verified Super Admin/Admin recipients. Treat login and identity failures as unhealthy until an administrator corrects and requeues the account. Keep terminal, IPC, and sync outages retryable, but record their first error and send one alert for that error state. Send size, currency, leverage, and non-demo mismatches through the same alert path.

The alert must omit MT5 passwords, login numbers, and server names. The inventory and monitoring pages remain the operational record; the audit log records each state change. Repeated identical heartbeat errors must not create repeated emails. Recovery clears a transient error note, while a corrected account must be requeued before another verification attempt.

## Alternatives considered

- Mark every agent error unhealthy: rejected because temporary terminal or IPC outages should retry automatically.
- Keep notes only in the admin page: rejected because the owner may not be watching the page when verification runs.
- Send email from the desktop agent: rejected because delivery belongs in the server-side outbox, where it is auditable and retryable.

## Constraints and non-goals

- Keep the local Windows MT5 desktop agent and existing PostgreSQL/Prisma architecture.
- Do not add migrations or alter existing account data.
- Do not place credentials or broker login identifiers in email.
- Do not change payment, allocation, trading rules, or live-capital behavior.
