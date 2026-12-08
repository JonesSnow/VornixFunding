-- Bind each direct-wallet quote to the customer's public sending address.
ALTER TABLE "Payment" ADD COLUMN "senderAddress" TEXT;
