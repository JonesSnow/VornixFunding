-- A confirmed on-chain transfer can settle only one VORNIX payment.
ALTER TABLE "Payment" ADD COLUMN "onchainTransferId" TEXT;
CREATE UNIQUE INDEX "Payment_onchainTransferId_key" ON "Payment"("onchainTransferId");
