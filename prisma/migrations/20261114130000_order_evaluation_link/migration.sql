ALTER TABLE "Evaluation"
ADD COLUMN "orderId" TEXT;

CREATE UNIQUE INDEX "Evaluation_orderId_key" ON "Evaluation"("orderId");

ALTER TABLE "Evaluation"
ADD CONSTRAINT "Evaluation_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
