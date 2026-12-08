ALTER TABLE "Evaluation"
  ADD COLUMN "returnOfferPercent" INTEGER,
  ADD COLUMN "returnOfferBaseAmount" DECIMAL(10,2),
  ADD COLUMN "returnOfferExpiresAt" TIMESTAMP(3);

ALTER TABLE "Order" ADD COLUMN "resetOfEvaluationId" TEXT;

CREATE INDEX "Order_resetOfEvaluationId_status_idx" ON "Order"("resetOfEvaluationId", "status");

-- One outstanding or completed comeback purchase per failed evaluation.
-- Expired or cancelled quotes can be replaced without losing their audit history.
CREATE UNIQUE INDEX "Order_one_active_reset_per_evaluation"
  ON "Order"("resetOfEvaluationId")
  WHERE "resetOfEvaluationId" IS NOT NULL AND "status" IN ('PENDING', 'PAID', 'FULFILLED');

ALTER TABLE "Order" ADD CONSTRAINT "Order_resetOfEvaluationId_fkey"
  FOREIGN KEY ("resetOfEvaluationId") REFERENCES "Evaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
