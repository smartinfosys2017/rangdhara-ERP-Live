/*
  Warnings:

  - You are about to drop the column `departmentIds` on the `StaffUser` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "departmentEmail" TEXT,
ADD COLUMN     "departmentMobile" TEXT,
ADD COLUMN     "departmentWhatsapp" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "enableNameInTicketSection" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isDefault" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mapTicketType" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "ticketManagementManagers" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "StaffUser" DROP COLUMN "departmentIds";

-- CreateTable
CREATE TABLE "_DepartmentToUserRole" (
    "A" INTEGER NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DepartmentToUserRole_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_DepartmentToStaffUser" (
    "A" INTEGER NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DepartmentToStaffUser_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_DepartmentToUserRole_B_index" ON "_DepartmentToUserRole"("B");

-- CreateIndex
CREATE INDEX "_DepartmentToStaffUser_B_index" ON "_DepartmentToStaffUser"("B");

-- AddForeignKey
ALTER TABLE "_DepartmentToUserRole" ADD CONSTRAINT "_DepartmentToUserRole_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToUserRole" ADD CONSTRAINT "_DepartmentToUserRole_B_fkey" FOREIGN KEY ("B") REFERENCES "UserRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToStaffUser" ADD CONSTRAINT "_DepartmentToStaffUser_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToStaffUser" ADD CONSTRAINT "_DepartmentToStaffUser_B_fkey" FOREIGN KEY ("B") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
