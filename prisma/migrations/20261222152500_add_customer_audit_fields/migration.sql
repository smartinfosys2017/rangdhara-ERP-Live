-- Add audit columns to Customer and allow updatedAt to remain NULL until edited
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "createby" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "updateby" TEXT;
ALTER TABLE "Customer" ALTER COLUMN "updatedAt" DROP NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "updatedAt" DROP DEFAULT;
