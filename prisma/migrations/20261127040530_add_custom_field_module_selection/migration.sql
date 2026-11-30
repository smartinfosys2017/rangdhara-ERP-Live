-- CreateTable
CREATE TABLE "CustomFieldModuleSelection" (
    "id" VARCHAR(36) NOT NULL,
    "moduleKey" VARCHAR(50) NOT NULL,
    "selectedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomFieldModuleSelection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldModuleSelection_moduleKey_key" ON "CustomFieldModuleSelection"("moduleKey");
