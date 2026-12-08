DO $$
BEGIN
  CREATE TYPE "RiskEventType" AS ENUM ('WARNING', 'BREACH');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "MT5Position"
  ALTER COLUMN "commission" DROP NOT NULL,
  ALTER COLUMN "commission" DROP DEFAULT;

CREATE TABLE IF NOT EXISTS "RiskEvent" (
  "id" TEXT NOT NULL,
  "evaluationId" TEXT NOT NULL,
  "ruleId" TEXT NOT NULL,
  "ruleName" TEXT NOT NULL,
  "type" "RiskEventType" NOT NULL,
  "message" TEXT NOT NULL,
  "currentValue" DOUBLE PRECISION NOT NULL,
  "threshold" DOUBLE PRECISION NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB,
  CONSTRAINT "RiskEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RiskCalculation" (
  "id" TEXT NOT NULL,
  "evaluationId" TEXT NOT NULL,
  "snapshotId" TEXT NOT NULL,
  "rulebookVersion" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "rules" JSONB NOT NULL,
  "inputs" JSONB NOT NULL,
  "result" JSONB NOT NULL,
  "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RiskCalculation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RiskEvent_evaluationId_timestamp_idx"
  ON "RiskEvent"("evaluationId", "timestamp");
CREATE INDEX IF NOT EXISTS "RiskEvent_ruleId_idx" ON "RiskEvent"("ruleId");
CREATE INDEX IF NOT EXISTS "RiskCalculation_evaluationId_calculatedAt_idx"
  ON "RiskCalculation"("evaluationId", "calculatedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "RiskCalculation_evaluationId_snapshotId_key"
  ON "RiskCalculation"("evaluationId", "snapshotId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RiskCalculation_evaluationId_fkey') THEN
    ALTER TABLE "RiskCalculation" ADD CONSTRAINT "RiskCalculation_evaluationId_fkey"
      FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RiskCalculation_snapshotId_fkey') THEN
    ALTER TABLE "RiskCalculation" ADD CONSTRAINT "RiskCalculation_snapshotId_fkey"
      FOREIGN KEY ("snapshotId") REFERENCES "AccountSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
