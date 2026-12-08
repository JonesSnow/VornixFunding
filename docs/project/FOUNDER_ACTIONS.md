# VORNIX founder actions

**Updated:** 2026-11-29

The VORNIX program catalogue and trading rules are finalized. The development catalogues contain the approved offers; the remaining actions below concern local administrator setup, real MT5 proof, and launch readiness.

## Owner handoff in order

1. **Receiving address configured.** The development environment contains a public receiving address that passes the application's format check. When testing a paid order, compare the checkout destination and network with the Receive screen in your wallet. A 100% promotional order skips the transfer.
2. **MT5 purchase proof completed.** The owner’s separate $5K complimentary test order assigned, activated, monitored real demo trades and closed automatically after the recorded daily and overall loss limits. This demo account remains suspended. Rotate its broker-side password and confirm the reset before allowing stock reuse.
3. **Controlled paid checkout completed on 29 November.** A $5K Beginner test order paid 5.60 USDT on BNB Smart Chain. The direct-wallet scanner recorded a confirmed transfer, fulfilled the order, assigned a verified account, and the first MT5 reports activated the evaluation. A separate credential email was accepted by SMTP. Two older BNB quotes remain disputed and require individual evidence review; do not credit them from this successful order.
4. **Continue controlled evaluations when needed.** The real demo breach and notifications are verified. A stage pass with a fresh replacement account and a funded USDC checkout remain separate proofs. Do not reuse the suspended test account before its broker-side password is rotated and the reset is checked.
5. **Approve the public launch inputs.** Supply the intended business identity, supported markets, support contact, and production domain. Confirm broker permission for the operating model and provide approved customer terms and privacy materials. Decide who controls production hosting and recovery. The developer can prepare the setup and run the launch checks once those inputs are available. Review the launch checklist and give the final go-ahead when the evidence is ready.

Routine feature work, local browser testing, reports, and the redesign can continue now. If Gmail or the database asks for fresh sign-in, the owner completes that prompt directly. A public launch may surface a provider or broker action that only an account owner can perform.

## Crypto checkout setup

- The current new-order checkout uses direct stablecoin transfers to one owner-controlled EVM wallet address. Checkout exposes only enabled, verified ERC-20 tokens on configured chains; this includes Binance-Peg BSC-USD on BNB Smart Chain, clearly identified separately from Tether-issued USDT. It has no payment-provider percentage fee; customers still pay network gas. NOWPayments support remains only for historical orders.
- The public receiving address is stored as `DIRECT_WALLET_ADDRESS` in `D:\VORNIX\.env.local`. Restart the website if you change it.
- A sending-wallet address is optional. Matching checks the receiving wallet, selected network and token contract, exact quoted amount, transaction success and finality. If a shared-wallet transfer could match multiple orders, VORNIX holds it for administrator review instead of assigning an account automatically.
- One funded USDT-on-BNB test reached confirmed payment, account assignment and MT5 activation on 29 November. Other token/network paths and disputed transfers still need separate review. See `VORNIX_PAYMENT_ARCHITECTURE.md` for the flow.

## Administrator setup

- The Neon development database already has one Super Admin and is served at `http://127.0.0.1:3002`; local PostgreSQL has no administrator and is served at `http://127.0.0.1:3000`. Sign-in sessions do not cross database modes.
- `pnpm.cmd admin:bootstrap` uses the database mode in `.env.local`. Use it only when that database has no Super Admin; it asks for the existing verified account and current password in hidden prompts, preserves the password, and writes an audit entry. It prints the matching sign-in URL (Neon defaults to port 3002, local to 3000; an explicit `PORT` is respected). If you already have a Neon Super Admin, sign in there and open Admin → Accounts instead of bootstrapping another account.

## Required before relying on MT5 outcomes

- **Credential safety:** A demo-account password was shared earlier in chat. Change it in MT5 before offering that account to another trader, then update the stored password in Admin → Accounts. Use unique account passwords and do not paste credentials into chat. At the owner's direction, the assigned trader receives broker, server, login and master password by email; successfully sent outbox copies are scrubbed. Email delivery and recipient mailbox security remain operational risks.
- Verified idle demo stock is scheduled for a desktop health check every 48 hours. If login, identity, balance, demo mode or connection checks fail, the account becomes unavailable for sale and the administrator is alerted. Existing MT5 trade history alone does not make a reset account unhealthy. The agent monitors trading only after assignment. Add matching verified stock for every offer you plan to deliver immediately.
- The Neon development app responds at `http://127.0.0.1:3002`; the separate local PostgreSQL app on port 3000 is stopped. The 29 November paid test reached active assignment and a healthy snapshot. A later operations check showed no currently active evaluation, while the monitor heartbeat remained healthy with zero errors. Do not start another agent while that heartbeat is healthy. The agent prevents a second process from controlling MT5; if its heartbeat becomes stale, start it in a separate PowerShell window from `D:\VORNIX`:

  ```powershell
  $env:VORNIX_API_URL = 'http://127.0.0.1:3002'
  .\agent\start.ps1
  ```

  The agent reads its API key from `.local-vornix`; no key needs to be pasted into the command. The latest code marks definitive login/identity failures unhealthy and emails verified administrators without including MT5 credentials. Temporary terminal communication failures remain retryable.
- After a controlled payment assigns an account, verify that the first fresh MT5 snapshot activates the evaluation automatically, then exercise finalized loss limits and stage progression with controlled demo activity before relying on automatic outcomes.
- Confirm that XM's terms permit the intended demo-account monitoring and MT5 Python integration.

## Required before any public launch

- Complete legal, privacy, compliance, security, operational, and backup reviews.
- Validate the commercial cost model against network, conversion, refund, and operating costs. The offer prices and trading rules are finalized; operating profitability has not been proven by the software checks.
- Make a separate production hosting and database decision. Current development runs locally on Windows and uses the existing Neon `development` branch; Neon `production` has not been modified.
- Approve a public-launch go/no-go.

Direct-wallet checkout has a configured public receiving address in the development environment. The BNB Smart Chain test above proved one funded transfer end to end; USDC and the other enabled networks remain unproved. A transfer found after a quote closes is flagged for administrator review and does not automatically assign an account. VORNIX has no customer refund request workflow under the current fee policy; payment errors and applicable legal rights go through Support. Reward transfers and live-capital claims remain unavailable.
