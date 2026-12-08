# VORNIX ADMIN WORKFLOW

**Status:** Proposed design — NOT approved. Part of the blueprint awaiting founder approval.
**Date:** 2026-11-01

---

## 1. Admin Roles and Permissions

| Role | Description | Permissions |
|---|---|---|
| **Super-Admin** | Founder / Owner | Full system access. All permissions. User management. Role assignment. System configuration. Database access via admin panel only. |
| **Admin** | Operations lead | Customer management, products, orders, payments, rewards, MT5 inventory, violations review, support, notifications, audit log read. Cannot manage roles or system config. |
| **Support** | Customer support | Customer view, order view, payment view, ticket management, notifications, reward request view. Cannot modify products, rulesets, or MT5 inventory. |
| **Risk Analyst** | Violation review | Violation review, trade history, account monitoring, audit log read. Cannot modify customer data or process payments. |
| **Viewer** | Read-only | Dashboard overview, audit log read. No write actions. |

All sensitive administrative actions are recorded in the audit log with: actor, action, target, timestamp, before/after state.

---

## 2. Customer Management

### 2.1 Customer List
- Filterable by: status (active, suspended, banned, pending verification), product, stage, registration date, last login.
- Searchable by: email, name, account ID, MT5 login.
- Actions: view detail, suspend/unsuspend, ban/unban, reset password, send notification, view audit trail.

### 2.2 Customer Detail
- Profile: email, name, KYC status (if implemented), 2FA status, registration date, last login, IP history.
- Active challenges: product, size, stage, status, progress, MT5 account, drawdown, profit target.
- Completed/failed challenges: history with dates, outcomes, rewards paid.
- Payment history: orders, invoices, payments, refunds, disputes.
- Reward requests: submitted, approved, rejected, paid, pending.
- Support tickets: open, closed, assigned.
- Violations: flags, reviews, outcomes.
- MT5 account assignments: current, historical.
- Audit trail: all admin actions on this customer.

### 2.3 Customer Actions (Admin-Initiated)
- Force stage progression (with audit reason).
- Force challenge failure (with audit reason).
- Grant/deny reward request override.
- Reassign MT5 account.
- Adjust account balance (broker adjustment simulation) — requires super-admin.
- Send custom notification.
- Export customer data (GDPR).

---

## 3. Product Management

### 3.1 Product Catalog
- List all products with: category, sizes, stages, status (draft, published, archived), visibility (public, hidden).
- Create/edit product: name, category, description, sizes, stages, ruleset reference, pricing, reward share, visibility.
- **Validation before publish:** All referenced stages exist; all stage rulesets are valid; all sizes have prices; reward share is 0-100%; at least one size is active.
- Bulk actions: publish, unpublish, archive, duplicate.

### 3.2 Stage Configuration
- For each product: number of stages, stage order.
- Per stage: profit target %, minimum trading days, max duration (optional), allowed instruments (optional).
- Validation: profit targets > 0; trading days ≥ 1; stage order sequential.

### 3.3 Pricing Management
- Per product × size: base price, currency (USD).
- Discount codes: code, % or fixed amount, max uses, expiry, applicable products.
- Price history: all changes logged with author, timestamp, old/new values.

### 3.4 Ruleset Management
- Named rulesets (reusable across products).
- Ruleset fields: daily loss %, overall loss % and type (static/trailing), min trade duration, prohibited behaviors (configurable flags), news trading allowed, weekend holding allowed, EA allowed, copy trading allowed.
- Versioned: changes create new version; products reference a specific version.
- Validation: daily loss 0-100; overall loss 0-100; trailing floor never decreases.

---

## 4. Order and Payment Management

### 4.1 Order List
- Filterable by: status (pending, paid, failed, expired, refunded, disputed), product, customer, date range, payment method.
- Searchable by: order ID, customer email, invoice ID.
- Actions: view detail, resend invoice, mark as paid (manual override — super-admin only, with reason), refund.

### 4.2 Order Detail
- Customer, product, size, price, discount, final amount.
- Payment timeline: invoice created, payment received, confirmations, status changes.
- Webhook log: all provider callbacks with verification status.
- MT5 allocation: assigned account, assignment time, credentials delivery status.

### 4.3 Payment States and Admin Actions
| State | Admin Actions |
|---|---|
| `pending` | Resend invoice, cancel order |
| `awaiting_payment` | Resend invoice, extend expiry, cancel |
| `confirming` | Wait (auto), force confirm (super-admin, with evidence) |
| `confirmed` | Trigger allocation, refund |
| `failed` | Retry, cancel, investigate |
| `expired` | Retry, cancel |
| `underpaid` | Request top-up, refund, accept partial (super-admin) |
| `overpaid` | Refund excess, credit to account |
| `refunded` | View only |
| `disputed` | Review evidence, resolve (approve/deny), escalate |

### 4.4 Refund Management
- Full or partial refunds.
- Reason required (customer request, failed allocation, violation, goodwill, other).
- Refund method: original payment method (crypto) or manual.
- Refund audit trail: initiator, reason, amount, tx hash (if crypto), status.

---

## 5. MT5 Account Inventory

### 5.1 Account Pool
- List all prepared demo accounts with: broker, server, account type (Beginner/Pro/Expert/Direct Funded), size, login, password (masked, reveal on demand), status (available, allocated, maintenance, disabled), assigned customer (if allocated), allocation date, last heartbeat.
- Add account: broker, server, type, size, login, password (encrypted at rest), notes.
- Edit: status, size, type, notes.
- Disable: mark unavailable for new allocations; existing allocation continues.
- Replace: allocate a new account to a customer; old account returns to pool (or disabled).

### 5.2 Allocation Workflow
1. Order reaches `confirmed` state.
2. System queries pool for available accounts matching product category and size.
3. If available: auto-assign (configurable) or present to admin for manual assignment.
4. If none available: alert admin; queue order; customer notified of delay.
5. On assignment: generate unique EA secret; send credentials to customer via secure channel (dashboard + email); start monitoring.

### 5.3 Account Monitoring Dashboard
- Real-time (heartbeat-based) view of all allocated accounts: equity, balance, daily P&L, overall drawdown, open positions, last heartbeat, status (healthy, warning, violation, offline).
- Violation flags: daily drawdown, overall drawdown, profit target hit, trading day count, prohibited behavior flags.
- Drill-down: trade history, equity curve, violation timeline.

---

## 6. Evaluation Management

### 6.1 Challenge Overview
- All active challenges with: customer, product, size, stage, start date, profit target progress, daily drawdown, overall drawdown, trading days completed, status (in progress, passed, failed, pending review).
- Bulk actions: force pass, force fail, extend stage (with reason).

### 6.2 Stage Transitions
- Automatic: when profit target met AND min trading days met AND no active violation → advance to next stage (or qualify).
- Manual override: admin can force transition with mandatory audit reason.
- Stage failure: daily/overall drawdown breach → immediate failure; customer notified; challenge ends.

### 6.3 Qualification and Funded Status
- On final stage pass: challenge status → `qualified`.
- Customer becomes eligible for reward requests per the product's reward terms.
- Direct Funded: on purchase + activation → immediately `active` (no evaluation stages).

---

## 7. Violation Review

### 7.1 Violation Queue
- All rule violations detected by the monitoring engine: daily drawdown, overall drawdown, prohibited behavior flags, account sharing signals, news trading (if restricted), etc.
- Each entry: customer, account, violation type, severity (info, warning, critical), detected at, evidence (trade tickets, equity snapshots, terminal IDs), status (pending, under review, dismissed, confirmed, escalated).

### 7.2 Review Workflow
1. **Auto-detected violations** enter queue as `pending`.
2. Risk Analyst or Admin reviews evidence.
3. Actions: `dismiss` (false positive, with reason), `confirm` (violation stands), `escalate` (to super-admin for account suspension/ban).
4. On `confirm`: challenge fails immediately (if drawdown) or warning issued (if behavioral).
5. Customer notified with specific violation details and appeal instructions.
6. Appeal process: customer submits evidence; admin reviews; final decision recorded.

### 7.3 Prohibited Behavior Investigation
- Account sharing: multiple terminal IDs, geolocation mismatch, simultaneous logins.
- Latency arbitrage: trade execution patterns vs. known feed latency.
- Martingale/grid: position sizing progression analysis.
- Copy trading: correlation analysis across accounts.
- All investigations documented in audit log with evidence attachments.

---

## 8. Reward and Payout Management

### 8.1 Reward Request Queue
- Customer submits request (dashboard) → enters queue as `pending`.
- Eligibility check (auto): qualified status, 14 days since last reward, min $100, no active violations, account active.
- Admin review: verify trading consistency, no prohibited behavior, equity curve review.
- Actions: `approve`, `reject` (with reason: insufficient profit, violation, ineligibility, other), `request_more_info`.

### 8.2 Approval and Payment
- On `approve`: reward amount calculated (profit × trader share), recorded.
- Payment initiated via finance process (initially manual; later automated to payment provider).
- Payment reference recorded (tx hash, bank ref, etc.).
- Customer notified with amount, reference, expected timeline.
- Request status → `paid` or `payment_pending`.

### 8.3 Payout History
- Complete ledger: customer, account, date, gross profit, trader share, amount paid, payment reference, status.
- Filterable, exportable (CSV).
- Reconciliation against payment provider records.

---

## 9. Support Ticket Management

### 9.1 Ticket System
- Customer submits via dashboard or email → creates ticket.
- Categories: technical, payment, account, rules, reward, general, complaint.
- Priority: low, medium, high, urgent.
- Assignment: auto to Support or manual.
- SLA: first response < 24h (business days), resolution < 72h.

### 9.2 Ticket Workflow
- Statuses: `open`, `in_progress`, `awaiting_customer`, `resolved`, `closed`.
- Internal notes (admin-only) vs. customer replies.
- Escalation to Admin/Super-Admin for policy decisions.
- Customer satisfaction survey on close.

---

## 10. Notification Management

### 10.1 Notification Types
- System: welcome, order confirmed, payment received, account assigned, stage passed, stage failed, violation warning, violation confirmed, reward approved, reward rejected, reward paid, ticket reply, maintenance, policy update.
- Channels: in-app (dashboard), email, (future: SMS, push).

### 10.2 Notification Templates
- Editable subject, body (Markdown), variables (customer_name, account_size, stage, amount, etc.).
- Preview and test send.
- Version history.

### 10.3 Broadcast Notifications
- Send to: all customers, by product, by status, custom segment.
- Schedule or send immediately.
- Audit log of all broadcasts.

---

## 11. Admin Role and Permission Management

### 11.1 User Management (Super-Admin Only)
- Create admin user: email, name, role, 2FA enforced.
- Edit: role, status (active/inactive), password reset.
- Deactivate: revoke all sessions, preserve audit trail.

### 11.2 Permission Matrix
| Permission | Super-Admin | Admin | Support | Risk Analyst | Viewer |
|---|---|---|---|---|---|
| Customer view | ✅ | ✅ | ✅ | ✅ | ✅ |
| Customer edit/suspend | ✅ | ✅ | ❌ | ❌ | ❌ |
| Product CRUD | ✅ | ✅ | ❌ | ❌ | ❌ |
| Ruleset CRUD | ✅ | ✅ | ❌ | ❌ | ❌ |
| Pricing CRUD | ✅ | ✅ | ❌ | ❌ | ❌ |
| Order view | ✅ | ✅ | ✅ | ❌ | ✅ |
| Payment override | ✅ | ❌ | ❌ | ❌ | ❌ |
| Refund | ✅ | ✅ | ❌ | ❌ | ❌ |
| MT5 inventory CRUD | ✅ | ✅ | ❌ | ❌ | ❌ |
| Allocation manual | ✅ | ✅ | ❌ | ❌ | ❌ |
| Violation review | ✅ | ✅ | ❌ | ✅ | ❌ |
| Violation dismiss/confirm | ✅ | ✅ | ❌ | ✅ | ❌ |
| Account suspend/ban | ✅ | ✅ | ❌ | ❌ | ❌ |
| Reward approve/reject | ✅ | ✅ | ❌ | ❌ | ❌ |
| Reward payment | ✅ | ❌ | ❌ | ❌ | ❌ |
| Support tickets | ✅ | ✅ | ✅ | ❌ | ❌ |
| Notification templates | ✅ | ✅ | ❌ | ❌ | ❌ |
| Broadcast notifications | ✅ | ✅ | ❌ | ❌ | ❌ |
| Admin user management | ✅ | ❌ | ❌ | ❌ | ❌ |
| System configuration | ✅ | ❌ | ❌ | ❌ | ❌ |
| Audit log full access | ✅ | ✅ (own actions) | ❌ | ❌ | ✅ (read) |

---

## 12. Audit Log

### 12.1 Events Logged
- All admin actions (CRUD on any entity).
- All payment state changes (including webhook processing).
- All rule evaluations resulting in violation flags.
- All stage transitions (auto and manual).
- All reward request decisions.
- All MT5 allocation changes.
- All credential reveals (MT5 password view).
- All customer-impacting notifications.
- Login/logout, 2FA events, password resets.
- Configuration changes.

### 12.2 Audit Log Fields
- Timestamp (UTC, ISO 8601).
- Actor (admin user ID, role, IP).
- Action (verb + entity, e.g., `customer.suspend`, `payment.refund`).
- Target (entity type + ID).
- Before state (JSON, masked for secrets).
- After state (JSON, masked for secrets).
- Reason (free text, required for sensitive actions).
- Correlation ID (links related events, e.g., order → payment → allocation).

### 12.3 Audit Log Access
- Super-Admin: full access, export, search all fields.
- Admin: own actions + customer-related actions for customers they manage.
- Risk Analyst: violation-related actions.
- Viewer: read-only, no sensitive fields (passwords, secrets, MT5 credentials).

---

## 13. System Health Monitoring (Admin Dashboard)

- Database: connection pool, query latency, migration status.
- Payment provider: webhook success rate, pending invoices, disputed payments.
- MT5 collector: ingest rate, accounts online/offline, heartbeat lag, error rate.
- Email: queue depth, delivery rate, bounce rate.
- Background jobs: queue depth, success/failure rate, retry count.
- API: request rate, error rate, p95 latency.
- Alerts: configured thresholds with on-call notification.

---

## 14. Operational Procedures (Documented for Admin Team)

| Procedure | Trigger | Steps | Owner |
|---|---|---|---|
| New customer onboarding | Auto | Verify email → create profile → send welcome | System |
| Order payment received | Webhook | Verify → confirm → allocate MT5 → send credentials | System + Admin (if no auto) |
| Daily drawdown breach | Heartbeat | Flag violation → fail challenge → notify customer | System |
| Overall drawdown breach | Heartbeat | Flag violation → fail challenge → notify customer | System |
| Profit target reached | Trade close | Check trading days → advance stage or qualify → notify | System |
| Reward request submitted | Customer | Eligibility check → queue → admin review → approve/reject → pay | Admin |
| MT5 account offline | Missing heartbeats | Alert admin → investigate → reassign if needed | Admin |
| Account sharing detected | Terminal ID change | Flag violation → investigate → suspend if confirmed | Risk Analyst |
| Refund requested | Customer/Support | Verify reason → approve → process → notify | Admin |
| Broker maintenance | Scheduled | Pause monitoring → notify affected customers → resume | Admin |
| Emergency stop | Super-Admin | Disable all allocations, pause payments, notify all | Super-Admin |

---

## 15. Status

**This document is part of the blueprint awaiting founder approval.** No admin panel has been built. All workflows are design proposals.