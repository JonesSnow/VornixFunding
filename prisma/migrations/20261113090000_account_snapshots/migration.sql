CREATE TABLE "AccountSnapshot" (
  "id" TEXT NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "agentId" TEXT NOT NULL,
  "equity" DECIMAL(18,2) NOT NULL,
  "balance" DECIMAL(18,2) NOT NULL,
  "profit" DECIMAL(18,2) NOT NULL,
  "margin" DECIMAL(18,2) NOT NULL,
  "freeMargin" DECIMAL(18,2) NOT NULL,
  "marginLevel" DECIMAL(18,4),
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "leverage" INTEGER,
  "terminalConnected" BOOLEAN NOT NULL DEFAULT false,
  "accountId" TEXT NOT NULL,
  CONSTRAINT "AccountSnapshot_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AccountSnapshot" (
  "id", "timestamp", "receivedAt", "agentId", "equity", "balance", "profit",
  "margin", "freeMargin", "marginLevel", "currency", "leverage", "terminalConnected", "accountId"
)
SELECT
  "id", "timestamp", "timestamp", 'legacy:' || "id", "equity", "balance", 0,
  "margin", "freeMargin", "marginLevel", "currency", "leverage", "terminalConnected", "accountId"
FROM "MonitoringRecord"
WHERE "symbol" = 'ACCOUNT' AND "price" = 0 AND "volume" = 0;

CREATE UNIQUE INDEX "AccountSnapshot_accountId_agentId_timestamp_key"
  ON "AccountSnapshot"("accountId", "agentId", "timestamp");
CREATE INDEX "AccountSnapshot_accountId_timestamp_idx"
  ON "AccountSnapshot"("accountId", "timestamp");
CREATE INDEX "AccountSnapshot_timestamp_idx" ON "AccountSnapshot"("timestamp");
ALTER TABLE "AccountSnapshot"
  ADD CONSTRAINT "AccountSnapshot_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "MT5Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
