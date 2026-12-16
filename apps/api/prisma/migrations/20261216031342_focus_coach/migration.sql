-- CreateEnum
CREATE TYPE "FocusCoachThreadStatus" AS ENUM ('OPEN', 'DONE');

-- CreateEnum
CREATE TYPE "FocusCoachRole" AS ENUM ('PERSON', 'COACH');

-- AlterTable
ALTER TABLE "FocusGoal" ADD COLUMN     "recommendation" JSONB;

-- CreateTable
CREATE TABLE "FocusCoachThread" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "templateId" TEXT,
    "status" "FocusCoachThreadStatus" NOT NULL DEFAULT 'OPEN',
    "goalId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusCoachThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusCoachMessage" (
    "id" UUID NOT NULL,
    "threadId" UUID NOT NULL,
    "role" "FocusCoachRole" NOT NULL,
    "text" TEXT NOT NULL,
    "proposal" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusCoachMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusProfileFact" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "noWeightTargets" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusProfileFact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusAiUsage" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "cacheWriteTokens" INTEGER NOT NULL,
    "cacheReadTokens" INTEGER NOT NULL,
    "costMicros" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusAiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FocusCoachThread_userId_updatedAt_idx" ON "FocusCoachThread"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "FocusCoachMessage_threadId_createdAt_idx" ON "FocusCoachMessage"("threadId", "createdAt");

-- CreateIndex
CREATE INDEX "FocusProfileFact_userId_idx" ON "FocusProfileFact"("userId");

-- CreateIndex
CREATE INDEX "FocusAiUsage_createdAt_idx" ON "FocusAiUsage"("createdAt");

-- CreateIndex
CREATE INDEX "FocusAiUsage_userId_createdAt_idx" ON "FocusAiUsage"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "FocusCoachThread" ADD CONSTRAINT "FocusCoachThread_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusCoachThread" ADD CONSTRAINT "FocusCoachThread_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "FocusGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusCoachMessage" ADD CONSTRAINT "FocusCoachMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "FocusCoachThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusProfileFact" ADD CONSTRAINT "FocusProfileFact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusAiUsage" ADD CONSTRAINT "FocusAiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

