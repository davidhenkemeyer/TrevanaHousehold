-- Stores that no longer exist (App Store, Google Play, RevenueCat Web Billing):
-- those subscriptions came through RevenueCat, which is gone. Gifts stay.
UPDATE "Subscription" SET "store" = NULL WHERE "store" IS NOT NULL AND "store"::text <> 'PROMOTIONAL';

-- AlterEnum
BEGIN;
CREATE TYPE "BillingStore_new" AS ENUM ('STRIPE', 'PROMOTIONAL');
ALTER TABLE "Subscription" ALTER COLUMN "store" TYPE "BillingStore_new" USING ("store"::text::"BillingStore_new");
ALTER TYPE "BillingStore" RENAME TO "BillingStore_old";
ALTER TYPE "BillingStore_new" RENAME TO "BillingStore";
DROP TYPE "public"."BillingStore_old";
COMMIT;

-- AlterTable
ALTER TABLE "Family" ADD COLUMN     "billingCustomerId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Family_billingCustomerId_key" ON "Family"("billingCustomerId");

