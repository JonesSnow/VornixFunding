-- Record a verified owner-sent USDC refund transfer, with unique chain proof.
ALTER TABLE "Refund" ADD COLUMN "refundTransferId" TEXT;
ALTER TABLE "Refund" ADD COLUMN "refundTransactionHash" TEXT;
CREATE UNIQUE INDEX "Refund_refundTransferId_key" ON "Refund"("refundTransferId");
CREATE UNIQUE INDEX "Refund_refundTransactionHash_key" ON "Refund"("refundTransactionHash");
