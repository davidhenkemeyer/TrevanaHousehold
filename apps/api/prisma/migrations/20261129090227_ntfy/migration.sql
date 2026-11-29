-- AlterTable
ALTER TABLE "User" ADD COLUMN     "ntfyTopic" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_ntfyTopic_key" ON "User"("ntfyTopic");

