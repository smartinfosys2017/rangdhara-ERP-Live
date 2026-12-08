-- AlterTable
ALTER TABLE "Holiday" ADD COLUMN     "customFields" JSONB DEFAULT '{}';

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "customFields" JSONB DEFAULT '{}';
