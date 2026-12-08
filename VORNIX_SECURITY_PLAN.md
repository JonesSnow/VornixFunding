# VORNIX SECURITY PLAN

**Status:** Proposed
**Date:** 2026-11-01

---

## 1. Authentication

- Strong password handling (bcrypt/argon2).
- Email verification where appropriate.
- Secure session management.
- Rate limiting on login attempts.
- Session invalidation on password change.

## 2. Authorization

- Role-based access control (RBAC): super-admin, admin, support, viewer.
- Server-side authorization on every request — never trust the browser.
- Super-admin: full control. Other admins: scoped permissions.

## 3. Input Validation

- Validate all inputs at trust boundaries.
- Reject malformed or oversized payloads.
- Sanitize before use in queries or responses.

## 4. Payment Security

- Verify webhook signatures (HMAC).
- Enforce idempotency keys.
- Reject forged payment confirmations.
- Validate amount, currency, network, invoice, and order.
- Prevent duplicate account allocation.
- Handle delayed, repeated, and inconsistent webhooks.
- Keep uncertain payments pending for reconciliation.
- Maintain complete payment audit records.
- **Never** activate an account based solely on frontend confirmation.

## 5. MT5 Security

- Per-account HMAC secrets; never in logs or frontend responses.
- Replay protection (5-minute timestamp window).
- Secret rotation with grace window.
- Never transmit broker credentials to our backend.
- Never expose MT5 credentials through insecure API responses or logs.

## 6. Data Protection

- Customer personal information.
- Payment records.
- MT5 credentials.
- Database credentials.
- Administrative operations.
- Trading account data.
- Encrypted sensitive data at rest.

## 7. Infrastructure Security

- Secure HTTP headers (CSP, HSTS, X-Frame-Options, etc.).
- HTTPS everywhere.
- CSRF protections where applicable.
- Secrets via environment variables; never hardcoded or committed.
- No-Leak / Secret Guard hook active.

## 8. Audit

- All sensitive administrative actions recorded.
- Complete audit history for payments, rewards, rule violations, and admin actions.

## 9. Safe Error Handling

- Never leak stack traces, credentials, or internal state to clients.
- Log safely — no secrets in logs.

## 10. Abuse Prevention

- Rate limiting.
- Evidence-based violation detection (no auto-bans on weak signals).
- Configurable rules.
- Audit trails.
- Administrative review for ambiguous violations.