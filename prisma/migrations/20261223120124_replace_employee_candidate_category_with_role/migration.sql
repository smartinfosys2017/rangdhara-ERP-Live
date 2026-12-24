/*
  Warnings:

  - You are about to drop the column `CategoryName` on the `employee_candidate_status` table. All the data in the column will be lost.
  - Added the required column `RoleName` to the `employee_candidate_status` table without a default value. This is not possible if the table is not empty.
  - Added the required column `roleId` to the `employee_candidate_status` table without a default value. This is not possible if the table is not empty.

*/
-- Delete existing records as previously requested
DELETE FROM "employee_candidate_status";

-- Replace CategoryName with optional role and module fields
ALTER TABLE "employee_candidate_status"
DROP COLUMN IF EXISTS "CategoryName",
ADD COLUMN IF NOT EXISTS "roleId" TEXT,
ADD COLUMN IF NOT EXISTS "RoleName" VARCHAR(255),
ADD COLUMN IF NOT EXISTS "module" VARCHAR(150),
ADD COLUMN IF NOT EXISTS "moduleName" VARCHAR(255);