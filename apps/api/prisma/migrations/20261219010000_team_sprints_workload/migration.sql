-- CreateEnum
CREATE TYPE "SprintStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SprintOutcome" AS ENUM ('DONE', 'CARRIED', 'REMOVED');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "backlogRank" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "carriedOverFrom" INTEGER,
ADD COLUMN     "sprintId" UUID;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "nextSprintNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "Sprint" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "goal" TEXT NOT NULL DEFAULT '',
    "status" "SprintStatus" NOT NULL DEFAULT 'PLANNED',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SprintEntry" (
    "id" UUID NOT NULL,
    "sprintId" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL,
    "removedAt" TIMESTAMP(3),
    "outcome" "SprintOutcome",
    "estimateMinutes" INTEGER,

    CONSTRAINT "SprintEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeOff" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeOff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Sprint_teamId_status_idx" ON "Sprint"("teamId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Sprint_teamId_number_key" ON "Sprint"("teamId", "number");

-- CreateIndex
CREATE INDEX "SprintEntry_sprintId_idx" ON "SprintEntry"("sprintId");

-- CreateIndex
CREATE INDEX "SprintEntry_taskId_idx" ON "SprintEntry"("taskId");

-- CreateIndex
CREATE INDEX "TimeOff_workspaceId_endDate_idx" ON "TimeOff"("workspaceId", "endDate");

-- CreateIndex
CREATE INDEX "TimeOff_memberId_idx" ON "TimeOff"("memberId");

-- CreateIndex
CREATE INDEX "Task_sprintId_idx" ON "Task"("sprintId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEntry" ADD CONSTRAINT "SprintEntry_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEntry" ADD CONSTRAINT "SprintEntry_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeOff" ADD CONSTRAINT "TimeOff_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeOff" ADD CONSTRAINT "TimeOff_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "WorkspaceMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeOff" ADD CONSTRAINT "TimeOff_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "WorkspaceMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing tasks join the backlog in the order they were made.
UPDATE "Task" SET "backlogRank" = "number" * 1024;
