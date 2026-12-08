CREATE TYPE "MonitoringStatus" AS ENUM (
  'DISCONNECTED',
  'STARTING',
  'CONNECTED',
  'SYNCHRONIZING',
  'HEALTHY',
  'STALE',
  'ERROR',
  'RECONNECTING',
  'DISABLED'
);

CREATE TYPE "MT5AccountMode" AS ENUM ('UNVERIFIED', 'DEMO', 'CONTEST', 'REAL');

ALTER TABLE "Product"
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD';

ALTER TABLE "MT5Account"
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN "leverage" INTEGER,
  ADD COLUMN "accountMode" "MT5AccountMode" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "lastVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "verificationNote" TEXT,
  ADD COLUMN "monitoringStatus" "MonitoringStatus" NOT NULL DEFAULT 'DISCONNECTED';

CREATE UNIQUE INDEX "MT5Account_accountId_key" ON "MT5Account"("accountId");
CREATE UNIQUE INDEX "MT5Account_login_server_key" ON "MT5Account"("login", "server");

ALTER TABLE "MonitoringRecord"
  ADD COLUMN "marginLevel" DECIMAL(18,4),
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN "leverage" INTEGER,
  ADD COLUMN "terminalConnected" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MonitoringRecord"
  ADD CONSTRAINT "MonitoringRecord_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "MT5Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MonitoringAgent" (
  "agentId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "status" "MonitoringStatus" NOT NULL DEFAULT 'HEALTHY',
  "lastHeartbeat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "accountsMonitored" INTEGER NOT NULL DEFAULT 0,
  "errorCount" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MonitoringAgent_pkey" PRIMARY KEY ("agentId")
);

CREATE INDEX "MonitoringAgent_lastHeartbeat_idx" ON "MonitoringAgent"("lastHeartbeat");

CREATE TABLE "MT5Position" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "ticket" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "side" TEXT NOT NULL,
  "volume" DECIMAL(18,8) NOT NULL,
  "openPrice" DECIMAL(18,8) NOT NULL,
  "currentPrice" DECIMAL(18,8) NOT NULL,
  "stopLoss" DECIMAL(18,8),
  "takeProfit" DECIMAL(18,8),
  "profit" DECIMAL(18,2) NOT NULL,
  "swap" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "commission" DECIMAL(18,2),
  "openedAt" TIMESTAMP(3) NOT NULL,
  "isOpen" BOOLEAN NOT NULL DEFAULT true,
  "closedAt" TIMESTAMP(3),
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MT5Position_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MT5Position_accountId_fkey" FOREIGN KEY ("accountId")
    REFERENCES "MT5Account"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MT5Position_accountId_ticket_key" ON "MT5Position"("accountId", "ticket");
CREATE INDEX "MT5Position_accountId_isOpen_idx" ON "MT5Position"("accountId", "isOpen");

CREATE TABLE "MT5Deal" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "ticket" TEXT NOT NULL,
  "positionTicket" TEXT,
  "symbol" TEXT NOT NULL,
  "entry" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "volume" DECIMAL(18,8) NOT NULL,
  "price" DECIMAL(18,8) NOT NULL,
  "profit" DECIMAL(18,2) NOT NULL,
  "commission" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "swap" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MT5Deal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MT5Deal_accountId_fkey" FOREIGN KEY ("accountId")
    REFERENCES "MT5Account"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MT5Deal_accountId_ticket_key" ON "MT5Deal"("accountId", "ticket");
CREATE INDEX "MT5Deal_accountId_occurredAt_idx" ON "MT5Deal"("accountId", "occurredAt");
