-- CreateTable
CREATE TABLE "payhead_type" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "effectOnTotalSalary" VARCHAR(20) NOT NULL DEFAULT '+',
    "status" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "customFields" JSONB DEFAULT '{}',
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),

    CONSTRAINT "payhead_type_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payhead_type_name_idx" ON "payhead_type"("name");

-- CreateIndex
CREATE INDEX "payhead_type_effectOnTotalSalary_idx" ON "payhead_type"("effectOnTotalSalary");

-- CreateIndex
CREATE INDEX "payhead_type_status_idx" ON "payhead_type"("status");

-- CreateIndex
CREATE INDEX "payhead_type_deletedAt_idx" ON "payhead_type"("deletedAt");

-- CreateIndex
CREATE INDEX "payhead_type_createdAt_idx" ON "payhead_type"("createdAt");

-- Seed PayHead Type permissions idempotently
INSERT INTO "UserPermission" ("id", "slug", "name", "description", "createdAt")
VALUES
    ('a4d60f01-8c3e-4d1a-9b11-000000000001', 'payhead-type.list', 'PayHead Type List', 'Permission to list payhead types.', CURRENT_TIMESTAMP),
    ('a4d60f01-8c3e-4d1a-9b11-000000000002', 'payhead-type.view', 'View PayHead Types', 'Permission to view payhead types.', CURRENT_TIMESTAMP),
    ('a4d60f01-8c3e-4d1a-9b11-000000000003', 'payhead-type.manage', 'Manage PayHead Types', 'Permission to create and manage payhead types.', CURRENT_TIMESTAMP),
    ('a4d60f01-8c3e-4d1a-9b11-000000000004', 'payhead-type.edit', 'Edit PayHead Type', 'Permission to edit payhead type details.', CURRENT_TIMESTAMP),
    ('a4d60f01-8c3e-4d1a-9b11-000000000005', 'payhead-type.delete', 'Delete PayHead Type', 'Permission to delete payhead types.', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Grant PayHead Type permissions to superadmin and owner roles if present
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
    'payhead-type.list',
    'payhead-type.view',
    'payhead-type.manage',
    'payhead-type.edit',
    'payhead-type.delete'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- Wire existing "PayHead Type" menu entry under HR -> Salary/Wages (or create if missing)
UPDATE "Menu"
SET
    "slug" = 'payhead-type',
    "path" = '/hr/payhead-type',
    "permission" = 'payhead-type.list',
    "status" = true,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE LOWER(TRIM("title")) = 'payhead type'
  AND ("slug" IS NULL OR "path" IS NULL OR LOWER("slug") = 'payhead-type');

INSERT INTO "Menu" ("id", "title", "slug", "path", "parentId", "permission", "sortOrder", "status", "menuType", "target", "createdAt", "updatedAt")
SELECT
    'a4d60f01-8c3e-4d1a-9b11-000000000101',
    'PayHead Type',
    'payhead-type',
    '/hr/payhead-type',
    parent."id",
    'payhead-type.list',
    0,
    true,
    'item',
    '_self',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE parent."title" = 'Salary/Wages'
  AND NOT EXISTS (
    SELECT 1 FROM "Menu" WHERE LOWER("slug") = 'payhead-type'
  )
LIMIT 1;
