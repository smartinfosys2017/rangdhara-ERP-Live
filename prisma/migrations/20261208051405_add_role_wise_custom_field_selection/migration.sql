/*
  Warnings:

  - A unique constraint covering the columns `[moduleKey,recordKey,roleId]` on the table `custom_field_module_selection` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "custom_field_module_selection_moduleKey_recordKey_key";

-- AlterTable
ALTER TABLE "custom_field_module_selection" ADD COLUMN     "requiredFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "roleId" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "custom_field_module_selection_roleId_idx" ON "custom_field_module_selection"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_module_selection_moduleKey_recordKey_roleId_key" ON "custom_field_module_selection"("moduleKey", "recordKey", "roleId");
