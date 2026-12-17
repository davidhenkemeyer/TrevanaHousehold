-- CreateEnum
CREATE TYPE "FocusPlanTier" AS ENUM ('BASIC', 'SILVER', 'GOLD');

-- CreateTable
CREATE TABLE "FocusSubscription" (
    "userId" UUID NOT NULL,
    "tier" "FocusPlanTier",
    "priceId" TEXT,
    "interval" TEXT,
    "expiresAt" TIMESTAMP(3),
    "willRenew" BOOLEAN NOT NULL DEFAULT false,
    "giftTier" "FocusPlanTier",
    "giftEndsAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusSubscription_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FocusGiftCode" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "tier" "FocusPlanTier" NOT NULL,
    "days" INTEGER NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusGiftCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusGiftRedemption" (
    "id" UUID NOT NULL,
    "codeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusGiftRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FocusGiftCode_codeHash_key" ON "FocusGiftCode"("codeHash");

-- CreateIndex
CREATE INDEX "FocusGiftRedemption_userId_idx" ON "FocusGiftRedemption"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FocusGiftRedemption_codeId_userId_key" ON "FocusGiftRedemption"("codeId", "userId");

-- AddForeignKey
ALTER TABLE "FocusSubscription" ADD CONSTRAINT "FocusSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusGiftRedemption" ADD CONSTRAINT "FocusGiftRedemption_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "FocusGiftCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusGiftRedemption" ADD CONSTRAINT "FocusGiftRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

