# Crypto Checkout Amount and Gas Clarity Plan

> **For agentic workers:** Use this plan as the implementation checklist.

**Goal:** Show a two-decimal stablecoin amount, explain that network gas is paid separately by the customer, and prevent shared-wallet payment collisions from crediting the wrong order.

**Architecture:** Keep the current shared EVM receiving wallet and blockchain monitor. Quote USD-priced products at exact cents in stablecoins; because identical open quotes cannot identify a customer on a shared address, detect concurrent matching orders and fail closed to admin review. Disable volatile native-coin checkout until fiat-to-coin conversion is implemented.

**Tech Stack:** Next.js, TypeScript, Prisma, PostgreSQL, Vitest.

## Constraints

- Do not ask customers to paste a transaction hash.
- Do not include gas in the VORNIX transfer amount; show a clear note that the wallet charges gas separately in the selected network’s native coin.
- Do not auto-credit an ambiguous transfer.
- Keep historical payment quotes and statuses intact.
- Never expose wallet credentials or private keys.

## Tasks

1. Add failing tests that require only verified USDC/USDT options, two-decimal quotes, and no automatic credit when multiple pending orders share the same amount/network/address.
2. Disable ETH/BNB new checkouts and reject disabled options on the server, while allowing historical quotes to continue reconciliation.
3. Quote stablecoin transfers at exact cents. Detect all matching open orders for a transfer; mark the candidates for review and notify them/admin without assigning stock when more than one can match.
4. Simplify the checkout amount section, provide per-button copy feedback, and add a highlighted separate gas reminder with the correct native gas coin for each network.
5. Update the payment architecture notes; run focused payment tests and typecheck, then report remaining operational limits.

## Review focus

- Same-price orders open at once: no order may be credited automatically if the payment cannot be attributed uniquely.
- Disabled ETH/BNB submitted directly to the API: checkout must reject it.
- Existing six-decimal pending quotes: reconciliation must still use their stored exact amount.
- Native gas token differs by network: show POL, ETH or BNB as appropriate.
- Copy feedback: only the button used reports success.
