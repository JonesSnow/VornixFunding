ALTER TABLE "Order"
  ADD COLUMN "checkoutKey" TEXT,
  ADD COLUMN "reservedAccountId" TEXT,
  ADD COLUMN "reservationExpiresAt" TIMESTAMP(3);

ALTER TABLE "Payment"
  ADD COLUMN "payAmount" DECIMAL(36,18),
  ADD COLUMN "payCurrency" TEXT,
  ADD COLUMN "payinExtraId" TEXT,
  ADD COLUMN "payinExtraIdName" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_checkoutKey_key" ON "Order"("checkoutKey");
CREATE UNIQUE INDEX "Order_reservedAccountId_key" ON "Order"("reservedAccountId");
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");
CREATE INDEX "Order_status_reservationExpiresAt_idx" ON "Order"("status", "reservationExpiresAt");

CREATE UNIQUE INDEX "Payment_providerPaymentId_key" ON "Payment"("providerPaymentId");
CREATE INDEX "Payment_orderId_status_idx" ON "Payment"("orderId", "status");

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_reservedAccountId_fkey"
  FOREIGN KEY ("reservedAccountId") REFERENCES "MT5Account"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
