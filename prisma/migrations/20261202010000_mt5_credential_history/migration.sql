CREATE TABLE "MT5CredentialHistory" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "replacedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MT5CredentialHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MT5CredentialHistory_accountId_replacedAt_idx" ON "MT5CredentialHistory"("accountId", "replacedAt");

ALTER TABLE "MT5CredentialHistory" ADD CONSTRAINT "MT5CredentialHistory_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "MT5Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
