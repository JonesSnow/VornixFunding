# VORNIX LAUNCH CHECKLIST

**Status:** Proposed — nothing is ready for launch
**Date:** 2026-11-01

---

## 1. Technical

- [ ] Production configuration verified.
- [ ] Database isolation confirmed (production branch, not dev).
- [ ] Migrations reviewed and applied via `prisma migrate deploy`.
- [ ] Backups configured and restore-tested.
- [ ] Deployment pipeline configured and tested.
- [ ] Secrets stored securely; no hardcoded credentials.
- [ ] Monitoring and alerting configured.
- [ ] Error handling verified (no stack traces or secrets exposed).
- [ ] Rate limiting active.
- [ ] HTTPS everywhere; secure headers configured.

## 2. Payment Provider

- [ ] Provider eligibility verified.
- [ ] Sandbox/test mode tested end-to-end.
- [ ] Webhook signature verification tested.
- [ ] Idempotency tested.
- [ ] All payment states tested.
- [ ] Refund handling tested.
- [ ] Founder approval for live payments obtained.

## 3. MT5 / Broker

- [ ] Broker permission confirmed for EAs on demo accounts.
- [ ] EA tested against a real authorized demo account.
- [ ] Data flow verified (balance, equity, trades, heartbeat).
- [ ] Authentication (HMAC) verified.
- [ ] Offline detection and alerting tested.
- [ ] Mock adapter separated from production code.

## 4. Legal & Compliance

- [ ] Legal position of business model reviewed for intended jurisdictions.
- [ ] Simulated-trading disclosures prepared and reviewed.
- [ ] Reward arrangement legality assessed.
- [ ] Consumer protection, refund/cancellation, privacy, and data protection policies prepared.
- [ ] Payment-provider eligibility confirmed.
- [ ] Advertising restrictions reviewed.
- [ ] Tax and accounting requirements addressed.
- [ ] Broker agreement terms reviewed.

**Do not claim legal approval without evidence from qualified professionals.**

## 5. Operational

- [ ] Customer support processes defined.
- [ ] Notification templates prepared.
- [ ] Admin procedures documented.
- [ ] Financial reporting configured.
- [ ] Audit systems operational.
- [ ] Customer policies published (refund, cancellation, privacy).

## 6. Founder Approval Required Before Launch

- [ ] Pricing approved.
- [ ] Trading rules approved.
- [ ] Reward terms approved.
- [ ] Payment provider enabled.
- [ ] Broker integration enabled.
- [ ] Legal review completed.
- [ ] Production data access authorized.

**Do not launch live payments or customer rewards merely because the software is ready.**