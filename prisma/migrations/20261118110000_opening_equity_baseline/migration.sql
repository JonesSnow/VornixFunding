ALTER TABLE "DailyRiskBaseline"
  ADD COLUMN "accountId" TEXT,
  ADD COLUMN "startOfDayEquity" DECIMAL(18, 2),
  ADD COLUMN "openingCapturedAt" TIMESTAMP(3);
