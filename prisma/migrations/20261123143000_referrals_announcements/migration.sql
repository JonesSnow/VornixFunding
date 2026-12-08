ALTER TABLE "User" ADD COLUMN "referralCode" TEXT;
ALTER TABLE "User" ADD COLUMN "referredById" TEXT;

CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");
CREATE INDEX "User_referredById_emailVerified_idx" ON "User"("referredById", "emailVerified");
ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ReferralCampaign" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "signupEnabled" BOOLEAN NOT NULL DEFAULT true,
  "telegramEnabled" BOOLEAN NOT NULL DEFAULT false,
  "telegramTarget" INTEGER NOT NULL DEFAULT 10,
  "telegramChatId" TEXT,
  "rewardProductId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReferralCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TelegramInvite" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "inviteLink" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramInvite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TelegramInvite_ownerId_key" ON "TelegramInvite"("ownerId");
CREATE UNIQUE INDEX "TelegramInvite_inviteLink_key" ON "TelegramInvite"("inviteLink");
ALTER TABLE "TelegramInvite" ADD CONSTRAINT "TelegramInvite_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TelegramJoin" (
  "id" TEXT NOT NULL,
  "inviteId" TEXT NOT NULL,
  "telegramUserId" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastVerifiedAt" TIMESTAMP(3),
  CONSTRAINT "TelegramJoin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TelegramJoin_telegramUserId_key" ON "TelegramJoin"("telegramUserId");
CREATE INDEX "TelegramJoin_inviteId_active_idx" ON "TelegramJoin"("inviteId", "active");
ALTER TABLE "TelegramJoin" ADD CONSTRAINT "TelegramJoin_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "TelegramInvite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ReferralReward" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "milestone" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ELIGIBLE',
  "grantedOrderId" TEXT,
  "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "grantedAt" TIMESTAMP(3),
  CONSTRAINT "ReferralReward_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReferralReward_grantedOrderId_key" ON "ReferralReward"("grantedOrderId");
CREATE UNIQUE INDEX "ReferralReward_ownerId_milestone_key" ON "ReferralReward"("ownerId", "milestone");
ALTER TABLE "ReferralReward" ADD CONSTRAINT "ReferralReward_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Announcement" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "ctaLabel" TEXT,
  "ctaHref" TEXT,
  "audience" TEXT NOT NULL DEFAULT 'ALL',
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "priority" INTEGER NOT NULL DEFAULT 0,
  "authorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Announcement_isPublished_startsAt_endsAt_priority_idx" ON "Announcement"("isPublished", "startsAt", "endsAt", "priority");
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
