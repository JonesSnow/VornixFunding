# Customer Refund Review Design

## Intent

Give a customer a direct way to ask VORNIX to review a crypto purchase for a refund, and give operations an auditable review queue. The finalized rulebook already lists duplicate payment, service not delivered, unavailable account allocation, verified service error, and applicable consumer law as refund grounds.

## Goals

- A signed-in customer can request a full refund review for a payment that reached a provider-confirmed paid state.
- The request is tied to the customer's own order and payment, appears in purchase history, and creates an audit record.
- Super Admins and Admins can approve or reject a pending request. Rejection requires a written reason, and status changes notify the customer through the existing email outbox.
- The interface states that review and approval do not send money or confirm that a transfer occurred.

## Non-goals and constraints

- No provider refund API, wallet address collection, transfer, partial refund, manual payment override, or `PROCESSED` action.
- Do not automatically approve or reject based on whether an evaluation has started. Requests after service begins remain subject to the customer agreement and applicable law.
- Do not change the existing `Refund` data model; use its unique payment link, amount, reason, status, timestamps, and audit log.
- Only `COMPLETED` or `OVERPAID` payments can enter review. Pending, failed, expired, disputed, or already refunded records cannot.
- One refund review can be opened per payment. A later appeal can use Support.

## Approaches considered

1. Call a crypto provider refund endpoint. The merchant setup is not configured, the customer payout destination is not part of the purchase contract, and no transfer may be represented as completed.
2. Route refund questions to generic Support. This works as a fallback but loses the structured payment link, status queue, and audit trail already supported by the `Refund` model.
3. Reuse `Refund` for a customer request and an internal approve/reject review. This is the selected approach because it completes the request and decision workflow while preserving the existing no-transfer boundary.

## Behavior

- Customer submits a payment ID and a reason between 10 and 1,000 characters. The server derives the customer, order, and full refund-review amount from the database; it never trusts a client-supplied amount or owner ID.
- The customer sees `PENDING`, `APPROVED`, or `REJECTED` in purchase history. The request acknowledgement says no money was transferred.
- Admins see the request in the payment operations page. They can approve it for separate operations handling or reject it with a reason. This app does not provide a transfer or a way to mark it paid.
- All create/review actions are transactionally audited. Customer email is queued using the existing outbox.

## Implementation choices left to the builder

- Use the existing App Router, Prisma transaction, audit-log, and email-outbox patterns.
- No migration is needed. Add route tests and a customer history component test, then run the full unit suite and relevant checks.
