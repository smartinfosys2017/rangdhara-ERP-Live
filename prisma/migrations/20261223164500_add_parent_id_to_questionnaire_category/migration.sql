-- Add parentId column to questionnaire_category
ALTER TABLE "questionnaire_category" ADD COLUMN IF NOT EXISTS "parentId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "questionnaire_category_parentId_idx" ON "questionnaire_category"("parentId");
