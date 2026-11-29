-- CreateEnum
CREATE TYPE "PairingPurpose" AS ENUM ('DEVICE', 'LOGIN');

-- AlterTable
ALTER TABLE "PairingCode" ADD COLUMN     "purpose" "PairingPurpose" NOT NULL DEFAULT 'DEVICE';

