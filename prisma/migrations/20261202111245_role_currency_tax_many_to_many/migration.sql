/*
  Warnings:

  - You are about to drop the column `roleId` on the `Currency` table. All the data in the column will be lost.
  - You are about to drop the column `roleId` on the `Tax` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "Currency" DROP CONSTRAINT "Currency_roleId_fkey";

-- DropForeignKey
ALTER TABLE "Tax" DROP CONSTRAINT "Tax_roleId_fkey";

-- AlterTable
ALTER TABLE "Currency" DROP COLUMN "roleId";

-- AlterTable
ALTER TABLE "Tax" DROP COLUMN "roleId";

-- CreateTable
CREATE TABLE "_RoleTaxes" (
    "A" INTEGER NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_RoleTaxes_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_RoleCurrencies" (
    "A" INTEGER NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_RoleCurrencies_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_RoleTaxes_B_index" ON "_RoleTaxes"("B");

-- CreateIndex
CREATE INDEX "_RoleCurrencies_B_index" ON "_RoleCurrencies"("B");

-- AddForeignKey
ALTER TABLE "_RoleTaxes" ADD CONSTRAINT "_RoleTaxes_A_fkey" FOREIGN KEY ("A") REFERENCES "Tax"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RoleTaxes" ADD CONSTRAINT "_RoleTaxes_B_fkey" FOREIGN KEY ("B") REFERENCES "UserRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RoleCurrencies" ADD CONSTRAINT "_RoleCurrencies_A_fkey" FOREIGN KEY ("A") REFERENCES "Currency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RoleCurrencies" ADD CONSTRAINT "_RoleCurrencies_B_fkey" FOREIGN KEY ("B") REFERENCES "UserRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
