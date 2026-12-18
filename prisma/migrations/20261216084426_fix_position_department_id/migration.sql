/*
  Warnings:

  - The primary key for the `Contact` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `ContractType` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Currency` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `CustomFieldValue` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Customer` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Department` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `EstimateRequest` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `EstimateRequestForm` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `ExpenseCategory` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `PaymentMethod` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Project` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Service` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Setting` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Sources` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Statuses` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Task` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Tax` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Ticket` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `_DepartmentToStaffUser` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `_DepartmentToUserRole` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `_RoleCurrencies` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `_RoleTaxes` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- DropForeignKey
ALTER TABLE "_DepartmentToStaffUser" DROP CONSTRAINT "_DepartmentToStaffUser_A_fkey";

-- DropForeignKey
ALTER TABLE "_DepartmentToUserRole" DROP CONSTRAINT "_DepartmentToUserRole_A_fkey";

-- DropForeignKey
ALTER TABLE "_RoleCurrencies" DROP CONSTRAINT "_RoleCurrencies_A_fkey";

-- DropForeignKey
ALTER TABLE "_RoleTaxes" DROP CONSTRAINT "_RoleTaxes_A_fkey";

-- DropForeignKey
ALTER TABLE "position" DROP CONSTRAINT "position_departmentId_fkey";

-- AlterTable
ALTER TABLE "Contact" DROP CONSTRAINT "Contact_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Contact_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Contact_id_seq";

-- AlterTable
ALTER TABLE "ContractType" DROP CONSTRAINT "ContractType_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "ContractType_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "ContractType_id_seq";

-- AlterTable
ALTER TABLE "Currency" DROP CONSTRAINT "Currency_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Currency_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Currency_id_seq";

-- AlterTable
ALTER TABLE "CustomFieldValue" DROP CONSTRAINT "CustomFieldValue_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "CustomFieldValue_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "CustomFieldValue_id_seq";

-- AlterTable
ALTER TABLE "Customer" DROP CONSTRAINT "Customer_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Customer_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Customer_id_seq";

-- AlterTable
ALTER TABLE "Department" DROP CONSTRAINT "Department_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Department_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Department_id_seq";

-- AlterTable
ALTER TABLE "EstimateRequest" DROP CONSTRAINT "EstimateRequest_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "EstimateRequest_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "EstimateRequest_id_seq";

-- AlterTable
ALTER TABLE "EstimateRequestForm" DROP CONSTRAINT "EstimateRequestForm_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "EstimateRequestForm_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "EstimateRequestForm_id_seq";

-- AlterTable
ALTER TABLE "ExpenseCategory" DROP CONSTRAINT "ExpenseCategory_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "ExpenseCategory_id_seq";

-- AlterTable
ALTER TABLE "PaymentMethod" DROP CONSTRAINT "PaymentMethod_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "PaymentMethod_id_seq";

-- AlterTable
ALTER TABLE "Project" DROP CONSTRAINT "Project_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Project_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Project_id_seq";

-- AlterTable
ALTER TABLE "Service" DROP CONSTRAINT "Service_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Service_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Service_id_seq";

-- AlterTable
ALTER TABLE "Setting" DROP CONSTRAINT "Setting_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Setting_id_seq";

-- AlterTable
ALTER TABLE "Sources" DROP CONSTRAINT "Sources_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Sources_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Sources_id_seq";

-- AlterTable
ALTER TABLE "Statuses" DROP CONSTRAINT "Statuses_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Statuses_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Statuses_id_seq";

-- AlterTable
ALTER TABLE "Task" DROP CONSTRAINT "Task_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Task_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Task_id_seq";

-- AlterTable
ALTER TABLE "Tax" DROP CONSTRAINT "Tax_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Tax_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Tax_id_seq";

-- AlterTable
ALTER TABLE "Ticket" DROP CONSTRAINT "Ticket_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Ticket_id_seq";

-- AlterTable
ALTER TABLE "_DepartmentToStaffUser" DROP CONSTRAINT "_DepartmentToStaffUser_AB_pkey",
ALTER COLUMN "A" SET DATA TYPE TEXT,
ADD CONSTRAINT "_DepartmentToStaffUser_AB_pkey" PRIMARY KEY ("A", "B");

-- AlterTable
ALTER TABLE "_DepartmentToUserRole" DROP CONSTRAINT "_DepartmentToUserRole_AB_pkey",
ALTER COLUMN "A" SET DATA TYPE TEXT,
ADD CONSTRAINT "_DepartmentToUserRole_AB_pkey" PRIMARY KEY ("A", "B");

-- AlterTable
ALTER TABLE "_RoleCurrencies" DROP CONSTRAINT "_RoleCurrencies_AB_pkey",
ALTER COLUMN "A" SET DATA TYPE TEXT,
ADD CONSTRAINT "_RoleCurrencies_AB_pkey" PRIMARY KEY ("A", "B");

-- AlterTable
ALTER TABLE "_RoleTaxes" DROP CONSTRAINT "_RoleTaxes_AB_pkey",
ALTER COLUMN "A" SET DATA TYPE TEXT,
ADD CONSTRAINT "_RoleTaxes_AB_pkey" PRIMARY KEY ("A", "B");

-- AlterTable
ALTER TABLE "position" ALTER COLUMN "departmentId" SET DATA TYPE TEXT;

-- AddForeignKey
ALTER TABLE "position" ADD CONSTRAINT "position_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToUserRole" ADD CONSTRAINT "_DepartmentToUserRole_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToStaffUser" ADD CONSTRAINT "_DepartmentToStaffUser_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RoleTaxes" ADD CONSTRAINT "_RoleTaxes_A_fkey" FOREIGN KEY ("A") REFERENCES "Tax"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RoleCurrencies" ADD CONSTRAINT "_RoleCurrencies_A_fkey" FOREIGN KEY ("A") REFERENCES "Currency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
