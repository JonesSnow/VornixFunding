ALTER TABLE "Product"
  ALTER COLUMN "profitTarget" DROP NOT NULL;

ALTER TABLE "Product"
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "terms" JSONB;

CREATE INDEX "Product_isPublished_archivedAt_createdAt_idx"
  ON "Product"("isPublished", "archivedAt", "createdAt");
