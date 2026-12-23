-- CreateTable
CREATE TABLE "payhead" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "payHeadTypeId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "payHeadEntryType" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "customFields" JSONB DEFAULT '{}',
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),

    CONSTRAINT "payhead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payhead_name_idx" ON "payhead"("name");

-- CreateIndex
CREATE INDEX "payhead_payHeadTypeId_idx" ON "payhead"("payHeadTypeId");

-- CreateIndex
CREATE INDEX "payhead_unitId_idx" ON "payhead"("unitId");

-- CreateIndex
CREATE INDEX "payhead_payHeadEntryType_idx" ON "payhead"("payHeadEntryType");

-- CreateIndex
CREATE INDEX "payhead_status_idx" ON "payhead"("status");

-- CreateIndex
CREATE INDEX "payhead_deletedAt_idx" ON "payhead"("deletedAt");

-- CreateIndex
CREATE INDEX "payhead_createdAt_idx" ON "payhead"("createdAt");

-- AddForeignKey
ALTER TABLE "payhead" ADD CONSTRAINT "payhead_payHeadTypeId_fkey" FOREIGN KEY ("payHeadTypeId") REFERENCES "payhead_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payhead" ADD CONSTRAINT "payhead_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed PayHead permissions idempotently
INSERT INTO "UserPermission" ("id", "slug", "name", "description", "createdAt")
VALUES
    ('d7e93c24-1f6b-4a2d-8c44-000000000001', 'payhead.list', 'PayHead List', 'Permission to list payheads.', CURRENT_TIMESTAMP),
    ('d7e93c24-1f6b-4a2d-8c44-000000000002', 'payhead.view', 'View PayHeads', 'Permission to view payheads.', CURRENT_TIMESTAMP),
    ('d7e93c24-1f6b-4a2d-8c44-000000000003', 'payhead.manage', 'Manage PayHeads', 'Permission to create and manage payheads.', CURRENT_TIMESTAMP),
    ('d7e93c24-1f6b-4a2d-8c44-000000000004', 'payhead.edit', 'Edit PayHead', 'Permission to edit payhead details.', CURRENT_TIMESTAMP),
    ('d7e93c24-1f6b-4a2d-8c44-000000000005', 'payhead.delete', 'Delete PayHead', 'Permission to delete payheads.', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Grant PayHead permissions to superadmin and owner roles if present
INSERT INTO "UserRolePermission" ("id", "roleId", "permissionId", "assignedAt")
SELECT
    md5(r."id" || ':' || p."id"),
    r."id",
    p."id",
    CURRENT_TIMESTAMP
FROM "UserRole" AS r
CROSS JOIN "UserPermission" AS p
WHERE r."slug" IN ('superadmin', 'owner')
  AND p."slug" IN (
    'payhead.list',
    'payhead.view',
    'payhead.manage',
    'payhead.edit',
    'payhead.delete'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- Wire existing "PayHeads" / "PayHead" menu entry under HR -> Salary/Wages (or create if missing)
UPDATE "Menu" AS m
SET
    "slug" = 'payhead',
    "path" = '/hr/payhead',
    "permission" = 'payhead.list',
    "status" = true,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE m."parentId" = parent."id"
  AND LOWER(TRIM(parent."title")) = 'salary/wages'
  AND LOWER(TRIM(m."title")) IN ('payhead', 'payheads')
  AND (m."slug" IS NULL OR m."path" IS NULL OR LOWER(m."slug") = 'payhead');

INSERT INTO "Menu" ("id", "title", "slug", "path", "parentId", "permission", "sortOrder", "status", "menuType", "target", "createdAt", "updatedAt")
SELECT
    'd7e93c24-1f6b-4a2d-8c44-000000000101',
    'PayHeads',
    'payhead',
    '/hr/payhead',
    parent."id",
    'payhead.list',
    1,
    true,
    'item',
    '_self',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE LOWER(TRIM(parent."title")) = 'salary/wages'
  AND NOT EXISTS (
    SELECT 1 FROM "Menu" WHERE LOWER("slug") = 'payhead'
  )
LIMIT 1;
