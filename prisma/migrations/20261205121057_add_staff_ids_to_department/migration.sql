-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "staffIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
