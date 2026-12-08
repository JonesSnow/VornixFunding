# VORNIX Operations Fixes — 2026-11-28

## Goal

Repair the specific admin, inventory, customer-status, monitoring, and direct-wallet issues reported by the owner. Preserve the existing product, local MT5 architecture, Neon development data, and all unrelated work in the already-dirty checkout.

## Work order

1. Trace the two recorded BSC transfers and every payment status writer. Keep mismatched on-chain evidence in a durable review state and prevent expiry or cancellation from erasing it; improve checkout errors and use the requested two-hour window.
2. Align MT5 inventory checks with the agreed acceptance rule: successful terminal login, matching account/server, USD balance matching its size, demo session, connected terminal. Leverage and old MT5 history do not fail stock verification.
3. Make admin-suspended evaluations consistently appear as failed to customers, close trading access, and stop monitoring.
4. Make inventory category/size organization and referral progress/reward approval understandable without changing the underlying reward policy.
5. Verify the existing user deletion, checkout cancellation, email credential delivery, 5-second login spacing, and 48-hour idle-stock health check; repair only demonstrated defects.
6. Run focused tests first, then project checks that can run locally. Inspect the live app/monitor state without issuing a payment or trade. Update the implementation checkpoint with what is verified and what still needs owner action.

## Safety

- No database reset, destructive migration, production deployment, GitHub push, real transfer, or live trade.
- Do not print credentials, wallet secrets, OTPs, or MT5 passwords.
- Never treat a mismatched transfer as paid or automatically assign an account.
- Preserve the working tree and all pre-existing user/agent changes.

## Acceptance

- A mismatched confirmed transfer retains its transaction reference and review reason through later payment scans and expiry sweeps.
- Inventory verification accepts a correct login/server/balance even if leverage is absent or differs; rejects wrong size/login/server.
- Suspended evaluations are shown as failed and no longer expose active account credentials or monitoring.
- Referral admin view explains who referred how many website/community users, the 10-person qualifying target, and how an approved reward is granted.
- Checkout states the separate gas reminder, support route, cancel feedback, two-hour deadline, and never displays more than two quote decimals.
- Focused tests pass; full checks and any blockers are reported accurately.
