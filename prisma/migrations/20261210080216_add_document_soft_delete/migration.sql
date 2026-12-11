-- AlterTable
ALTER TABLE "document_versions" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "document_versions_deletedAt_idx" ON "document_versions"("deletedAt");
