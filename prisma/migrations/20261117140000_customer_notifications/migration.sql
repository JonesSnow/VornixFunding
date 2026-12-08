-- Preserve existing notifications while adding idempotent customer event records.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PAYMENT_CONFIRMED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PAYMENT_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_ASSIGNED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVALUATION_ACTIVATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVALUATION_SUSPENDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'REWARD_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SUPPORT_UPDATED';

ALTER TABLE "Notification" ADD COLUMN "eventKey" TEXT;
CREATE UNIQUE INDEX "Notification_eventKey_key" ON "Notification"("eventKey");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt" DESC);
