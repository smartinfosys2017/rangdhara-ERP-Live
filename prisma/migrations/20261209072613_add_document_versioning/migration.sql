/*
  Warnings:

  - You are about to drop the column `attachments` on the `documents` table. All the data in the column will be lost.
  - You are about to drop the column `documentNumber` on the `documents` table. All the data in the column will be lost.
  - You are about to drop the column `issueDate` on the `documents` table. All the data in the column will be lost.
  - You are about to drop the column `validUntil` on the `documents` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "documents_documentNumber_idx";

-- AlterTable
ALTER TABLE "documents" DROP COLUMN "attachments",
DROP COLUMN "documentNumber",
DROP COLUMN "issueDate",
DROP COLUMN "validUntil";

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "documentNumber" VARCHAR(100) NOT NULL,
    "documentDescription" TEXT,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "isLifetime" BOOLEAN NOT NULL DEFAULT false,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_versions_documentId_idx" ON "document_versions"("documentId");

-- CreateIndex
CREATE INDEX "document_versions_documentNumber_idx" ON "document_versions"("documentNumber");

-- CreateIndex
CREATE INDEX "document_versions_isCurrent_idx" ON "document_versions"("isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_documentId_versionNumber_key" ON "document_versions"("documentId", "versionNumber");

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
