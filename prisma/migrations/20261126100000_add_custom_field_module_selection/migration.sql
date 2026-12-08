CREATE TABLE IF NOT EXISTS "custom_field_module_selection" (
    "id" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "selectedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "custom_field_module_selection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "custom_field_module_selection_moduleKey_key"
ON "custom_field_module_selection"("moduleKey");