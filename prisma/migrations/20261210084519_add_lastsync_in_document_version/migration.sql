-- AlterTable
ALTER TABLE "document_versions" ADD COLUMN     "lastSyncAt" TIMESTAMP(3),
ALTER COLUMN "issueDate" DROP NOT NULL;
