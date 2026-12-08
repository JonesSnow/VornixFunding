-- The 2026-11-17 owner decision replaces the old fixed reset fee on
-- published Beginner, Pro and Expert offers without changing trading rules.
UPDATE "Product"
SET "terms" = jsonb_set(
  "terms",
  '{evaluationReset}',
  '{"policyVersion":"2026-11-17","eligibleAfterFailure":true,"discountPercentRange":[20,80],"offerValidCalendarDays":14,"oneOfferPerFailedEvaluation":true,"allocatesNewAccount":true,"preservesPriorHistory":true}'::jsonb,
  true
), "updatedAt" = CURRENT_TIMESTAMP
WHERE "isPublished" = true
  AND "archivedAt" IS NULL
  AND "category" IN ('BEGINNER', 'PRO', 'EXPERT')
  AND "terms"->>'evaluationResetEnabled' = 'true'
  AND "terms"->>'version' = '2026-11-14'
  AND "terms"->'evaluationReset'->>'feePercentOfOriginal' = '50';
