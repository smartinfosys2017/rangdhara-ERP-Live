-- AlterTable
ALTER TABLE "BrandManufacturer" ADD COLUMN     "isProtected" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TransactionType" ADD COLUMN     "isProtected" BOOLEAN NOT NULL DEFAULT false;
