-- DropIndex
DROP INDEX "machine_master_machineNumber_key";

-- AlterTable
ALTER TABLE "Tax" ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'Percent';

-- CreateIndex
CREATE INDEX "machine_master_machineNumber_idx" ON "machine_master"("machineNumber");
