CREATE UNIQUE INDEX "RateLimit_key_key" ON "RateLimit"("key");
CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");
