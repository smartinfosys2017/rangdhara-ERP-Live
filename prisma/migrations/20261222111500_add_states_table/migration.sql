-- CreateTable
CREATE TABLE IF NOT EXISTS "states" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "code" VARCHAR(20),
    "countryId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "states_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "states_countryId_idx" ON "states"("countryId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "states_name_idx" ON "states"("name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "states_isActive_idx" ON "states"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "states_countryId_name_key" ON "states"("countryId", "name");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'states_countryId_fkey'
    ) THEN
        ALTER TABLE "states"
        ADD CONSTRAINT "states_countryId_fkey"
        FOREIGN KEY ("countryId") REFERENCES "countries"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
