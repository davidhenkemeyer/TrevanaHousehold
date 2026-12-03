-- Versioned Basic plan terms. New families get the current Basic (2);
-- every family that already exists keeps the first, more generous Basic (1).
ALTER TABLE "Family" ADD COLUMN "basicTerms" INTEGER NOT NULL DEFAULT 2;
UPDATE "Family" SET "basicTerms" = 1;
