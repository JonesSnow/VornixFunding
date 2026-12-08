-- Add the account size required by the product specification.
ALTER TYPE "AccountSize" ADD VALUE IF NOT EXISTS 'K60';

-- Products remain private drafts until an administrator explicitly publishes them.
ALTER TABLE "Product"
ADD COLUMN "isPublished" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "publishedAt" TIMESTAMP(3);

CREATE INDEX "Product_isPublished_createdAt_idx"
ON "Product"("isPublished", "createdAt");
