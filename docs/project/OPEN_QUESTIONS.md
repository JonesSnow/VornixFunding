# VORNIX decisions and operating gates

**Updated:** 2026-11-16. The catalogue, published trading rules, and initial simulated MT5 demo operating model are finalized. The current payment choice is direct native USDC to one owner-controlled public EVM address; no payment provider percentage fee is used. Network gas still applies.

## Decided and built in development

| Area | Current model |
|---|---|
| Offers | 17 published rulebook offers across Beginner, Pro, Expert and Direct-Funded; sizes, fees, stages and limits are displayed in the public catalogue. |
| Login and email | Returning customers sign in with email and password. Signup verification, recovery and protected MT5 credential reveal use Gmail email codes; lifecycle notices use the outbox. |
| Stock and allocation | Admin registers MT5 demo accounts. The local Windows agent verifies each stock account once. A confirmed purchase reserves or later assigns matching verified stock; an order without stock waits for preparation. |
| Monitoring and risk | Only assigned accounts receive recurring MT5 desktop reports. A fresh post-assignment report gates automatic activation. The server calculates rule outcomes from authenticated reports; evidence-based manual review covers conduct the feed cannot prove. |
| Payment | Native USDC on Polygon PoS, Base or Arbitrum One, sent from the customer's specified public self-custody address to the owner's public receiving address. The server checks exact sender, receiver, token, amount, receipt and confirmations through two public RPC endpoints. |

## Operating gates before collecting customer funds

| Gate | Current state | Owner action |
|---|---|---|
| Receiving wallet | `DIRECT_WALLET_ADDRESS` is blank in private configuration. No real quote can be issued. | Enter only the public EVM receiving address in `D:\VORNIX\.env.local` and restart the website. Never provide a seed phrase or private key. |
| Funded payment proof | Automated tests use synthetic transfers; a real transfer and settlement have not been observed. | Complete a controlled small native USDC transfer on each network, including the 64-confirmation check, assignment, email, and a late/wrong-amount review case. Network gas is unavoidable. |
| Inventory breadth | Previous live MT5 checks verified one Beginner account each at $5K, $10K and $50K; the other published offers have no known matching stock. | Add and initially verify the remaining demo inventory. Paid orders without stock enter the admin preparation queue; do not promise an immediate account. Rotate demo passwords previously shared in chat and use unique credentials. |
| Post-assignment risk proof | Database-backed tests cover allocation, monitoring handoff, activation and rule calculations with synthetic reports. | With an owner-authorized demo account, confirm the real fresh snapshot, rule breach and stage progression behavior before relying on automated outcomes. |
| Refund operation | Customers can request review and admins can approve or reject. Approval does not transfer funds. | Establish and test a separate owner-controlled on-chain refund procedure and record its outcome. |
| Public access and recovery | The app and MT5 agent run on this PC against Neon `development`; `127.0.0.1:3002` is visible only on this PC. | Design secure customer access, production database, backups/restore and legal/privacy/compliance operations before public launch. Do not expose the development server directly. |

Live capital and automatic reward transfers are outside the current demo model. For startup steps see the [Windows operations guide](../LOCAL_PC_OPERATIONS_GUIDE.md); for payment details see the [payment architecture](../../VORNIX_PAYMENT_ARCHITECTURE.md). Historical dated checkpoints remain in `docs/checkpoints/` and do not override this current plan.
