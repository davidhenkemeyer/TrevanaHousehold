-- CreateEnum
CREATE TYPE "FocusGoalShape" AS ENUM ('REACH', 'TIMES_PER_WEEK', 'UNDER_LIMIT', 'DAILY', 'COUNT_UP', 'MILESTONE', 'SELF_RATED');

-- CreateEnum
CREATE TYPE "FocusGoalStatus" AS ENUM ('ACTIVE', 'PAUSED', 'DONE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "FocusProfile" (
    "userId" UUID NOT NULL,
    "timeZone" TEXT NOT NULL,
    "ageConfirmedAt" TIMESTAMP(3) NOT NULL,
    "trialEndsAt" TIMESTAMP(3) NOT NULL,
    "digestTime" TEXT NOT NULL DEFAULT '07:30',
    "digestEmail" BOOLEAN NOT NULL DEFAULT true,
    "lastDigestOn" DATE,
    "billingCustomerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FocusGoal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "templateId" TEXT,
    "title" TEXT NOT NULL,
    "shape" "FocusGoalShape" NOT NULL,
    "unit" TEXT NOT NULL,
    "startValue" DOUBLE PRECISION,
    "targetValue" DOUBLE PRECISION,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "status" "FocusGoalStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FocusGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusGoalChange" (
    "id" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "fromValue" TEXT,
    "toValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FocusGoalChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusPlanItem" (
    "id" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "recurrence" JSONB NOT NULL,
    "isKey" BOOLEAN NOT NULL DEFAULT false,
    "countsToward" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FocusPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusCheckIn" (
    "id" UUID NOT NULL,
    "planItemId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FocusCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FocusEntry" (
    "id" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "checkInId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FocusEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FocusProfile_billingCustomerId_key" ON "FocusProfile"("billingCustomerId");

-- CreateIndex
CREATE INDEX "FocusGoal_userId_status_idx" ON "FocusGoal"("userId", "status");

-- CreateIndex
CREATE INDEX "FocusGoalChange_goalId_createdAt_idx" ON "FocusGoalChange"("goalId", "createdAt");

-- CreateIndex
CREATE INDEX "FocusPlanItem_goalId_idx" ON "FocusPlanItem"("goalId");

-- CreateIndex
CREATE UNIQUE INDEX "FocusCheckIn_planItemId_date_key" ON "FocusCheckIn"("planItemId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FocusEntry_checkInId_key" ON "FocusEntry"("checkInId");

-- CreateIndex
CREATE INDEX "FocusEntry_goalId_date_idx" ON "FocusEntry"("goalId", "date");

-- AddForeignKey
ALTER TABLE "FocusProfile" ADD CONSTRAINT "FocusProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusGoal" ADD CONSTRAINT "FocusGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusGoalChange" ADD CONSTRAINT "FocusGoalChange_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "FocusGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusPlanItem" ADD CONSTRAINT "FocusPlanItem_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "FocusGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusCheckIn" ADD CONSTRAINT "FocusCheckIn_planItemId_fkey" FOREIGN KEY ("planItemId") REFERENCES "FocusPlanItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusEntry" ADD CONSTRAINT "FocusEntry_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "FocusGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusEntry" ADD CONSTRAINT "FocusEntry_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "FocusCheckIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

