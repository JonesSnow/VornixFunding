# VORNIX owner-approved demo rulebook — 2026-11-18

This document records the owner's resolutions to the 17 conflicts in the master trading rulebook. The customer-facing version is `/public/trading-rules`; the machine-readable offer source is `src/lib/products/rulebook-catalogue-2026-11-18.json`. These terms apply only to purchases of the new 2026-11-18 offers. Existing orders and evaluations keep their original Product row and rules. The release script archives the old rows and creates 17 new rows in one transaction.

VORNIX currently supplies **simulated MT5 demo accounts**. The word “funded” is a programme name, not a statement that live capital has been provided. Reward calculation, approval and transfers are inactive. Never promise a cash reward or live brokerage account from this release.

## Programmes and fees

| Path | Sizes and USD fees | Stages / targets | Daily loss | Overall loss | Listed share |
|---|---|---|---:|---|---:|
| Beginner | $5K $7; $10K $12; $25K $25; $50K $45; $60K $55 | 3: 5%, 4%, 3% | 5% | 10% static | 80% |
| Pro | $10K $19; $25K $39; $50K $69; $60K $79 | 2: 8%, 5% | 5% | 10% static | 85% |
| Expert | $10K $29; $25K $59; $50K $99; $100K $179 | 1: 10% | 4% | 8% trailing | 90% |
| Direct-Funded | $10K $99; $25K $199; $50K $349; $100K $599 | No evaluation stage or target | 4% | 8% trailing | 80% |

The listed account size is the original starting balance used for fixed-dollar allowances. A compatible, healthy inventory account must match the purchased size. A paid or 100%-discounted order reserves or queues a matching account; the first fresh verified post-assignment report activates it. A passed evaluation stage requires another compatible demo account.

## Exact loss and exposure decisions

1. **Daily:** At 00:00–00:30 UTC, use the first verified equity report as opening equity. On an activation day, use the first verified post-activation report. Daily floor = opening equity − original starting balance × daily percentage. Equity includes floating and realized losses, commissions and swaps. At or below the floor is a breach. Example: $10,000 original, $12,000 opening, 5% daily allowance: $11,500 floor. A missed opening report is a monitoring gap, not an invented daily breach; stage progression waits. Independently verified overall and open-position limits continue to run.
2. **Overall static (Beginner/Pro):** Original balance minus 10%. The $10,000 floor is $9,000 and never rises. At or below it is a breach.
3. **Overall trailing (Expert/Direct-Funded):** Highest verified equity minus 8% of original balance. On $10,000 original, a $12,000 peak gives an $11,200 floor. New peaks can raise the floor; losses cannot lower it. At or below it is a breach.
4. **Open-position risk:** Beginner, Pro and Expert: 2% of original balance per position, 4% combined. Direct-Funded: 1% and 2%. Example: on $10,000 Beginner, $200 on one position or $400 combined is the upper limit; exceeding it is a breach. Use stop-loss distance, position size, contract specifications, account currency and conversion rates. Margin is not potential loss. No separate lot-size cap. Unknown risk is flagged for review; do not invent a number or automatically fail.

MT5 reports are sampled in a rotating desktop-terminal loop, so a saved snapshot proves the observed state at that time, not every intracycle price movement. Missing or stale reports never create an automatic loss breach. The agent must retain the source report and the decision evidence.

## Trading days, consistency and progression

- A qualifying UTC date has at least one valid completed trade held **60 seconds or longer** that closes on that date. Ten closes on one date count as one day. A 45-second manual scalp remains permitted but does not count.
- Beginner, Pro and Expert need **three qualifying days per evaluation stage**. The configured target, risk limits and 30% best-day consistency test must also pass. Direct-Funded needs **five qualifying days** before its first reward review.
- Best-day consistency = largest profitable UTC day's net profit ÷ total net profit × 100. It must be at most **30%** at every evaluation-stage pass and Direct-Funded reward review. Example: $1,000 total net profit permits at most $300 from the best day. A $400 best day delays eligibility; it does not itself fail the account.
- There is no maximum challenge duration. An active account **fails after 30 UTC calendar days without a qualifying trade**, measured from the last qualifying UTC date or activation when none exists. A short, non-qualifying trade does not reset the clock. Record the relevant dates and notify trader and admin.
- After a verified hard breach, the evaluation is failed, its assignment is closed, and the account is unavailable for reuse until password rotation and health checks. After a passed stage, the prior assignment closes and a fresh compatible demo account is queued. Missing data blocks a pass; it is not a failure.

## Strategy permissions and evidence

Manual scalping, day trading, swing trading, news trading, overnight/weekend holding and same-account hedging are allowed within risk limits. There is no undisclosed news blackout or automatic Friday closure. A position without a stop-loss is not automatically forbidden, but its risk still needs measurement.

EAs and automated execution, VPS trading, grid trading and **all** copy trading are banned on all four paths. Martingale is banned on Beginner and Pro; **manual** martingale is allowed on Expert and Direct-Funded within every risk limit. Latency arbitrage, feed or execution manipulation, identity fraud, account sharing and coordinated cross-account hedging are banned.

Ordinary MT5 snapshots and deals cannot prove EA, VPS, grid, martingale or copying by themselves. These are evidence-based conduct questions. A pattern-only guess cannot automatically fail a customer; keep the evidence and administrator review record. Automatic numeric breaches remain limited to independently verifiable inputs.

## Leverage and listed reward terms

Published market schedule: Beginner/Pro/Expert Forex 1:100, metals 1:50, indices and energies 1:20, crypto 1:2; Direct-Funded Forex 1:50, metals 1:25, indices and energies 1:10, crypto 1:2. Actual broker account-level leverage can be higher. **The advertised market-specific schedule is not technically enforced in this release.** Position risk and drawdown limits remain separate and monitored. Do not claim otherwise.

Listed reward timing begins after 14 calendar days, then every 14 days, with a $50 minimum. Direct-Funded also needs five qualifying days and 30% best-day consistency. Identity verification, reconciled trading data and verified payout details are prerequisites. These are published future operating terms; **reward requests, calculations, approvals and transfers are inactive** until that service is built and reviewed.

Paid fees are final, subject to applicable rights. There is no paid reset or self-service refund request. Support handles duplicate payments and delivery errors. Eligible failed evaluations may receive one optional new-purchase offer at a saved 20%–80% discount for 14 days; discounts do not stack and the previous attempt's history remains.

## Current implementation boundary

The 2026-11-18 Neon **development** catalogue was published with a backup branch first. Automated risk code handles the daily/overall floors, open-position caps when data is measurable, qualifying days, evaluation-stage consistency and 30-day inactivity. Strategy-method proof and advertised leverage enforcement are not automated. Direct-Funded reward eligibility and transfer remain inactive. No active trader lifecycle on live MT5 activity was verified at publication time; targeted tests exercise the boundaries, and further supervised demo activity is required before operating the firm for customers.
