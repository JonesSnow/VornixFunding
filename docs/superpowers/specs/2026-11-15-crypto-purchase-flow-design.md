# Crypto Purchase Flow Design

## Decision

The owner has replaced the previous “unpaid demo request / no checkout” decision with a crypto-only purchase flow. VORNIX will use the NOWPayments Payments API, with the merchant payout wallet configured in the NOWPayments account. VORNIX will never store a wallet private key or seed phrase.

## Customer journey

Catalogue → Buy account → Sign in / verify email → Review order and discount → Choose crypto → Pay the unique address and amount → Provider confirms → Order fulfilled → Reserved MT5 demo account assigned and monitored.

Customers can create checkout only when VORNIX has a compatible, verified, healthy and freshly monitored MT5 demo account. The account is reserved while the payment quote is valid, preventing two checkouts from consuming the same stock. Price and discount are calculated from the server-side published product and stored with the order.

## Payment and fulfillment

- Payment quote and status are obtained server-side from NOWPayments. The browser never receives the provider API key.
- Checkout defaults to NOWPayments Sandbox. Live transactions require NOWPAYMENTS_MODE=live, live credentials, an IPN secret, and a public HTTPS application URL.
- The app displays chosen coin/network, payment address, exact crypto amount, expiration and order total. No card or fiat-onramp option is offered.
- Payment is complete only after the provider reports finished and the order amount/currency match. Waiting, confirming, confirmed, sending, underpaid, overpaid, failed and expired states do not trigger account delivery.
- Authenticated polling supports local Windows use, where an external provider cannot reach localhost. A signed NOWPayments IPN endpoint is also supported when the app has a public HTTPS URL.
- Completion is idempotent. It changes payment/order state, consumes reserved stock, creates the evaluation, writes audit records, and queues customer email in one database transaction. The MT5 password is never sent by email.
- Expired or failed payments release stock reservation and discount use. Partial/overpayments remain held for review and do not allocate stock.

## Availability and operational limits

- No checkout order or external payment is created when there is no fresh matching demo stock or provider credentials are absent.
- Sandbox integration can be tested without real funds. Live crypto acceptance remains unverified until the owner configures a NOWPayments account, payout wallet, live API key and IPN secret, and completes a provider test.
- Checkout does not provide rewards, live trading capital, fiat payments, refunds or crypto payouts.
- The earlier master-spec payment deferral is superseded by the owner's newer crypto-only purchase instruction; legal/compliance review remains a launch requirement.

## Visual direction

Extend the existing Institutional Dark catalogue. Keep checkout as a focused order sheet: selected program and rules alongside fee, discount and crypto choice. Payment state becomes a clear address/QR and status timeline. Use existing compact typography, ruled separators, teal action and muted navy surfaces. No new visual identity or decorative 3D is needed on a payment task surface.

## Failure handling

- Provider unavailable or credentials missing: show a recoverable setup/service message and create no dangling order.
- Payment expires/fails: release reservation and discount use; allow a fresh checkout.
- Invalid/duplicate callback, wrong order or unsupported status: reject or safely ignore it; never fulfill.
- Payment completes after the reserved stock is removed: retain a paid, unfulfilled order for admin resolution; never silently lose the payment or assign another customer's account.

