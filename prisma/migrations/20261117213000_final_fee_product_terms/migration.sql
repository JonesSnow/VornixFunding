-- Align current published product terms with the owner's final-fee decision.
-- Historical orders, evaluations and audit records are left unchanged.
UPDATE "Product"
SET "terms" = jsonb_set(
  jsonb_set(
    "terms" - 'refundConditions' - 'refundAfterServiceBegins',
    '{paymentPolicy}',
    '{"version":"2026-11-17","programmeFeesFinalAfterPayment":true,"selfServiceRefundRequests":false,"paymentErrorSupport":true,"applicableRightsPreserved":true}'::jsonb,
    true
  ),
  '{discounts}',
  '"Administrator-issued codes and eligible failed-evaluation return offers may apply before payment; discounts cannot be stacked."'::jsonb,
  true
), "updatedAt" = CURRENT_TIMESTAMP
WHERE "isPublished" = true
  AND "archivedAt" IS NULL
  AND "terms"->>'version' = '2026-11-14'
  AND "terms" ? 'refundConditions';
