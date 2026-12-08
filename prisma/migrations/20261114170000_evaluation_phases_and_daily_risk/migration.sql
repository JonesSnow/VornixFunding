CREATE TYPE "EvaluationPhase" AS ENUM ('EVALUATION', 'FUNDED');

ALTER TABLE "Evaluation"
ADD COLUMN "phase" "EvaluationPhase" NOT NULL DEFAULT 'EVALUATION';

UPDATE "Evaluation" AS evaluation
SET "phase" = 'FUNDED'
FROM "Product" AS product
WHERE evaluation."productId" = product."id"
  AND product."category" = 'DIRECT_FUNDED';

CREATE TABLE "EvaluationAllocation" (
  "id" TEXT NOT NULL,
  "evaluationId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "phase" "EvaluationPhase" NOT NULL,
  "stage" "EvaluationStage",
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedAt" TIMESTAMP(3),
  CONSTRAINT "EvaluationAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EvaluationAllocation_evaluationId_accountId_key"
ON "EvaluationAllocation"("evaluationId", "accountId");

CREATE INDEX "EvaluationAllocation_evaluationId_assignedAt_idx"
ON "EvaluationAllocation"("evaluationId", "assignedAt");

CREATE INDEX "EvaluationAllocation_accountId_assignedAt_idx"
ON "EvaluationAllocation"("accountId", "assignedAt");

ALTER TABLE "EvaluationAllocation"
ADD CONSTRAINT "EvaluationAllocation_evaluationId_fkey"
FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EvaluationAllocation"
ADD CONSTRAINT "EvaluationAllocation_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "MT5Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "EvaluationAllocation" (
  "id", "evaluationId", "accountId", "phase", "stage", "assignedAt"
)
SELECT
  'backfill_' || md5(evaluation."id" || ':' || account."id"),
  evaluation."id",
  account."id",
  evaluation."phase",
  CASE WHEN product."category" = 'DIRECT_FUNDED' THEN NULL ELSE evaluation."currentStage" END,
  COALESCE(account."assignedAt", evaluation."startDate", evaluation."createdAt")
FROM "Evaluation" AS evaluation
JOIN "Product" AS product ON product."id" = evaluation."productId"
JOIN "MT5Account" AS account ON account."id" = evaluation."accountId"
WHERE evaluation."accountId" IS NOT NULL
ON CONFLICT ("evaluationId", "accountId") DO NOTHING;

CREATE TABLE "DailyRiskBaseline" (
  "id" TEXT NOT NULL,
  "evaluationId" TEXT NOT NULL,
  "tradingDate" DATE NOT NULL,
  "startOfDayBalance" DECIMAL(18,2) NOT NULL,
  "dailyLossFloor" DECIMAL(18,2) NOT NULL,
  "sourceSnapshotId" TEXT,
  "reconciledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DailyRiskBaseline_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DailyRiskBaseline_evaluationId_tradingDate_key"
ON "DailyRiskBaseline"("evaluationId", "tradingDate");

CREATE INDEX "DailyRiskBaseline_tradingDate_idx"
ON "DailyRiskBaseline"("tradingDate");

ALTER TABLE "DailyRiskBaseline"
ADD CONSTRAINT "DailyRiskBaseline_evaluationId_fkey"
FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
