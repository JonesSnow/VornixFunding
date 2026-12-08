# MT5 monitor single-instance checkpoint — 2026-11-16

## Completed

- Added an OS-level lock around the local MT5 agent so two processes cannot operate the same desktop terminal at once.
- A second process exits with an informational message before it connects to MT5. The OS releases the lock when the owning process closes; the lock file needs no manual cleanup.
- Restarted the visible local agent window on the updated code and confirmed it completed a fresh sweep of the existing three Neon development accounts.
- Updated the current operating status, limitations, traceability, technical architecture, and PC restart guidance to match the live state.

## Verification

- The new separate-process test failed before implementation because the lock did not exist; it passes now and checks both rejection while locked and acquisition after release.
- `pnpm.cmd test:agent`: **19/19 passed**.
- `pnpm.cmd test`: **399 passed, 3 skipped**.
- `pnpm.cmd typecheck` and `pnpm.cmd lint`: passed.
- The full browser suite passed **69/69** across desktop Chrome, mobile Chrome, and Firefox after the payment audit correction.
- `pnpm.cmd db:neon:status`: **13/13 migrations current**.
- A real second launch was rejected with “Another local MT5 monitor is already running”; the active agent then reported the database connected, **3 accounts monitored, 0 errors**, and inventory showed one available account each at $5K, $10K, and $50K.

## Still incomplete

- The NOWPayments sandbox key is blank, so a provider-backed crypto order, paid assignment, and purchase email remain unverified.
- The website is loopback-only; remote customer access and public payment callbacks require a separate server setup.
- No trade, order, payment, evaluation, migration, or manual database edit was made in this checkpoint.

No GitHub push was made.
