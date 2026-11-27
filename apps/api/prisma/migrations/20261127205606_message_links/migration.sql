-- CreateEnum
CREATE TYPE "LinkPurpose" AS ENUM ('SIGN_IN', 'VERIFY_EMAIL', 'DIGEST', 'INSTANT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MessageLink" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" "LinkPurpose" NOT NULL,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "MessageLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MessageLink_tokenHash_key" ON "MessageLink"("tokenHash");

-- CreateIndex
CREATE INDEX "MessageLink_userId_purpose_createdAt_idx" ON "MessageLink"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "MessageLink_expiresAt_idx" ON "MessageLink"("expiresAt");

-- AddForeignKey
ALTER TABLE "MessageLink" ADD CONSTRAINT "MessageLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

