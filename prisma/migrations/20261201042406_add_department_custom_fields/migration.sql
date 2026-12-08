/*
  Warnings:

  - You are about to drop the `CustomFieldModuleSelection` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "customFields" JSONB;

-- DropTable
DROP TABLE "CustomFieldModuleSelection";
