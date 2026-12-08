-- AlterTable
ALTER TABLE "item_groups" ADD COLUMN     "isProduction" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "machine_master" ADD COLUMN     "departmentIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "staffIds" JSONB NOT NULL DEFAULT '[]';
