# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js, TypeScript, Tailwind CSS, Prisma and PostgreSQL. The application is intended to run locally on the owner's Windows PC; Neon development is used for the current remote development database. No cloud-hosted product redesign is in scope.

## Users

- **Traders and visitors:** compare published evaluation offers, review the exact account size and rules, create and verify an account, pay through crypto checkout when configured, then review their own evaluation and MT5 demo-account activity.
- **Administrators (confirmed in the master specification):** configure products, stages and rules; manage demo-account inventory and assignments; review monitoring, risk, support and audit records.

The owner confirmed a crypto-only purchase model for the current offers. NOWPayments is the selected payment provider; the merchant destination wallet is configured at the provider, and VORNIX must never store wallet private keys or seed phrases.

## Purpose and mechanism

VORNIX is a self-managed evaluation and operations platform. Its backend owns product rules, allocation, monitoring records, risk decisions and progression. A local monitoring agent is intended to interact with actual MT5 desktop demo accounts and report verified account activity to the VORNIX backend.

## Public positioning

The owner confirmed that the public site should lead with a transparent simulated-trading evaluation. Education can remain a later connected layer; it is not the lead promise for the current public experience.

## Current operating model

- The initial operating model uses simulated MT5 demo accounts.
- The owner-finalized catalogue contains 17 programs with published sizes, fees and rules, including four Direct-Funded demo paths; 27 evaluation stages are active across the staged programs.
- Customers can buy a published offer using crypto only. Checkout reserves one fresh, healthy, matching MT5 demo account, creates a unique provider payment address, and assigns the account only after server-verified provider completion and a second monitoring check.
- A payment-confirmed order may stay in `PAID` for operations review if its reserved account loses monitoring health. Customer credentials remain protected by email OTP and are available only after evaluation activation.
- NOWPayments sandbox is the default. The local environment currently has blank provider placeholders, so no crypto payment can be created until the owner supplies credentials directly in `.env.local`. Live mode additionally requires a public HTTPS callback and operational/legal verification.
- VORNIX still operates simulated MT5 demo accounts only. It does not provide live trading capital, brokerage services, or reward/payout transfers.
- Gmail email delivery supports signup verification, password recovery, and protected MT5 credential reveal; routine sign-in uses the customer's password. Transactional customer communication uses the same delivery foundation where implemented.

## Product scope

The existing project includes a public site and catalogue, email-based registration and sign-in, trader workspaces, administration, product and rules configuration, MT5 inventory, local monitoring integration, risk evaluation, notifications and operational records. Preserve the established Next.js/TypeScript/Tailwind/Prisma/PostgreSQL architecture and backend authorization.

## Constraints and evidence

- Do not show fabricated performance, account availability, customer results, funding promises, approved fees or checkout as real.
- Distinguish verified database offers from planning proposals.
- Trader dashboards may show only the authenticated trader's own records and must label stale or unavailable MT5 data.
- Admin actions require appropriate authorization and audit records.
- Preserve the local-first Windows deployment and actual MT5 desktop interaction; do not replace them with an external prop-firm platform or broker API.
- Do not enable or claim live crypto collection until the provider account, live credentials, callback delivery, fulfillment and legal/compliance review have been verified.
- Public launch remains subject to approved program terms, risk definitions, legal/compliance review, and real MT5 demo verification.

## Open decisions

- Legal, privacy and compliance approval before public launch.
- Operational verification that the finalized risk and progression rules behave correctly against fresh MT5 records and the configured trading-day boundary.
- Whether and how education products connect to the evaluation experience.
- Any live-capital, brokerage, reward or payout arrangement.
- Legal, privacy, compliance and operational approval for public launch.
