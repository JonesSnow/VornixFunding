# VORNIX rulebook catalogue design

## Intent

Make the user's 2026-11-14 VORNIX rulebook the single current source for the 17 draft programs, account sizes, fees, stage rules, and transparent public planning preview. The current Neon development branch has 26 unused drafts and 41 stages; all are unpublished and none has order or evaluation history. Their sizes, prices, reward splits, and Expert/Direct-Funded risk rules conflict with the current rulebook.

## Goals

- Represent exactly these program/size/price combinations as the active draft catalogue:

| Program | Account sizes and USD fees |
| --- | --- |
| Beginner | $5k/$7, $10k/$12, $25k/$25, $50k/$45, $60k/$55 |
| Pro | $10k/$19, $25k/$39, $50k/$69, $60k/$79 |
| Expert | $10k/$29, $25k/$59, $50k/$99, $100k/$179 |
| Direct-Funded | $10k/$99, $25k/$199, $50k/$349, $100k/$599 |

- Store Beginner targets 5/4/3%, Pro targets 8/5%, Expert target 10%; all evaluation rules use 5% daily and 10% static overall loss. Minimum days are 3 per Beginner/Pro stage and 5 for Expert.
- Represent Direct-Funded as a distinct no-evaluation product: no stage rows and no profit target; daily loss 4%, overall loss 6% static, 70% trader reward share, 1% per-trade risk, 2% combined open risk, 10 trading days before payout eligibility, and 30% best-day consistency for payout eligibility.
- Keep the 13 standard products at an 80% trader reward share.
- Soft-archive nine obsolete draft rows without deleting records or changing purchase history.
- Render exact draft terms as a clearly marked planning preview; database-published offers remain a separate, empty list until approved.
- Preserve local-first Windows, Next.js, TypeScript, Prisma, PostgreSQL/Neon development, MT5 desktop monitoring, no checkout, and no live-capital claims.

## Non-goals and release gates

- Do not publish offers, create orders, collect fees, send customer purchase notices, or start risk enforcement as part of catalogue reconciliation.
- Do not change Neon production or remove old draft records.
- Legal/compliance approval and final terms approval remain publication gates. The user's rulebook is the current implementation source, not evidence that public launch has been approved.
- The Direct-Funded live account lifecycle, actual payout transfers, and payment integration remain separate implementation work; the catalogue must describe Direct-Funded accurately without pretending those operations are enabled.

## Approach

1. Keep a duplicated static frontend proposal and separately edit database rows. Rejected because the two sources have already drifted.
2. Store the exact rulebook catalogue in the development database, use the same server-side product records to render the planning preview, and soft-archive legacy drafts. **Chosen** because the backend remains authoritative, the public and admin views agree, and existing records are preserved.
3. Publish the new rows or turn them into checkout products. Rejected because publication and payment collection are gated by the user's operating and legal decisions.

## Data and behavior

- Product sizes, fees, targets, loss limits, stages, reward share, payout conditions, exposure caps, and leverage are treated as backend terms, not browser-owned values.
- A Direct-Funded row has a null target and no evaluation stages. APIs must never manufacture a target or stage to make it resemble an evaluation program.
- Drafts are editable only before order/evaluation history. Published product terms remain immutable; a changed version requires a new audited version rather than editing existing customer terms.
- Soft-archived products are omitted from the active admin grid, public preview, and request matching. They remain recoverable in an archive view.
- Reconciliation is idempotent, transactionally guarded to local or Neon `development`, and aborts if any product has order/evaluation history or if the target branch is not development.

## Acceptance

- Active drafts equal the 17 combinations above with exactly 27 evaluation stage rows; four Direct-Funded rows have zero stages and no profit target.
- Nine legacy rows remain recoverable as archived; there are still no published offers.
- The public planning preview and admin grid display the same sizes, fees, rules, and Direct-Funded distinction.
- Tests cover exact values, direct-funded no-stage behavior, archive visibility, idempotent reconciliation, publish guards, and mobile/desktop layout.
