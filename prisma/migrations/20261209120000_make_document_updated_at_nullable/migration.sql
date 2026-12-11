-- Document
ALTER TABLE "documents"
ALTER COLUMN "updatedAt" DROP NOT NULL;

-- DocumentVersion
ALTER TABLE "document_versions"
ALTER COLUMN "updatedAt" DROP NOT NULL;

-- Production
ALTER TABLE "Production"
ALTER COLUMN "updatedAt" DROP NOT NULL;