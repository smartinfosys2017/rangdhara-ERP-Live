-- AlterTable
ALTER TABLE "position" ADD COLUMN     "customFields" JSONB DEFAULT '{}',
ADD COLUMN     "departmentId" INTEGER,
ADD COLUMN     "isDefault" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "position_departmentId_idx" ON "position"("departmentId");

-- AddForeignKey
ALTER TABLE "position" ADD CONSTRAINT "position_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
