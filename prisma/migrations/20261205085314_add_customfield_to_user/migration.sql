-- AlterTable
ALTER TABLE "StaffUser" ADD COLUMN     "departmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "customFields" JSONB;
