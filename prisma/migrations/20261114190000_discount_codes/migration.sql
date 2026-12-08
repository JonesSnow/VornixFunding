CREATE TYPE "DiscountKind" AS ENUM ('PERCENTAGE', 'FIXED');

CREATE TABLE "DiscountCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "DiscountKind" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "redeemedCount" INTEGER NOT NULL DEFAULT 0,
    "maxRedemptionsPerCustomer" INTEGER NOT NULL DEFAULT 1,
    "productCategory" "ProductCategory",
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscountCode_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiscountCode_value_check" CHECK ("value" > 0),
    CONSTRAINT "DiscountCode_percentage_check" CHECK ("kind" <> 'PERCENTAGE' OR "value" <= 100),
    CONSTRAINT "DiscountCode_maxRedemptions_check" CHECK ("maxRedemptions" IS NULL OR "maxRedemptions" > 0),
    CONSTRAINT "DiscountCode_redeemedCount_check" CHECK ("redeemedCount" >= 0),
    CONSTRAINT "DiscountCode_maxPerCustomer_check" CHECK ("maxRedemptionsPerCustomer" > 0),
    CONSTRAINT "DiscountCode_dateWindow_check" CHECK ("expiresAt" IS NULL OR "startsAt" IS NULL OR "expiresAt" > "startsAt")
);

CREATE TABLE "DiscountRedemption" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "codeValue" TEXT NOT NULL,
    "baseAmount" DECIMAL(10,2) NOT NULL,
    "discountAmount" DECIMAL(10,2) NOT NULL,
    "finalAmount" DECIMAL(10,2) NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscountRedemption_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiscountRedemption_baseAmount_check" CHECK ("baseAmount" >= 0),
    CONSTRAINT "DiscountRedemption_discountAmount_check" CHECK ("discountAmount" >= 0),
    CONSTRAINT "DiscountRedemption_finalAmount_check" CHECK ("finalAmount" >= 0),
    CONSTRAINT "DiscountRedemption_amounts_check" CHECK ("baseAmount" = "discountAmount" + "finalAmount")
);

CREATE UNIQUE INDEX "DiscountCode_code_key" ON "DiscountCode"("code");
CREATE INDEX "DiscountCode_isActive_startsAt_expiresAt_idx" ON "DiscountCode"("isActive", "startsAt", "expiresAt");
CREATE INDEX "DiscountCode_createdAt_idx" ON "DiscountCode"("createdAt");
CREATE UNIQUE INDEX "DiscountRedemption_orderId_key" ON "DiscountRedemption"("orderId");
CREATE INDEX "DiscountRedemption_codeId_customerId_idx" ON "DiscountRedemption"("codeId", "customerId");
CREATE INDEX "DiscountRedemption_customerId_redeemedAt_idx" ON "DiscountRedemption"("customerId", "redeemedAt");

ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DiscountRedemption" ADD CONSTRAINT "DiscountRedemption_codeId_fkey"
FOREIGN KEY ("codeId") REFERENCES "DiscountCode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DiscountRedemption" ADD CONSTRAINT "DiscountRedemption_customerId_fkey"
FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DiscountRedemption" ADD CONSTRAINT "DiscountRedemption_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
