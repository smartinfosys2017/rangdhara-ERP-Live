/*
  Warnings:

  - A unique constraint covering the columns `[moduleKey,recordKey]` on the table `custom_field_module_selection` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "custom_field_module_selection_moduleKey_key";

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_module_selection_moduleKey_recordKey_key" ON "custom_field_module_selection"("moduleKey", "recordKey");
