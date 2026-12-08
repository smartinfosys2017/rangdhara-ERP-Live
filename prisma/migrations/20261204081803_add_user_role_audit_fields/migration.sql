-- Add new columns. Keep updatedAt nullable initially.
ALTER TABLE "UserRole"
ADD COLUMN IF NOT EXISTS "createby" TEXT,
ADD COLUMN IF NOT EXISTS "customFields" JSONB,
ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "lastSyncAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "updateby" TEXT,
ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- Populate updatedAt for existing records.
UPDATE "UserRole"
SET "updatedAt" = COALESCE("createdAt", CURRENT_TIMESTAMP)
WHERE "updatedAt" IS NULL;

-- Make updatedAt required.
ALTER TABLE "UserRole"
ALTER COLUMN "updatedAt" SET NOT NULL;