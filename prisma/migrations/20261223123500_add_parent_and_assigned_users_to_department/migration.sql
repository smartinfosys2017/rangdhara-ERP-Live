-- Add parentId and assignedUserIds columns to Department
ALTER TABLE "Department" ADD COLUMN IF NOT EXISTS "parentId" TEXT;
ALTER TABLE "Department" ADD COLUMN IF NOT EXISTS "assignedUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Department_parentId_idx" ON "Department"("parentId");
