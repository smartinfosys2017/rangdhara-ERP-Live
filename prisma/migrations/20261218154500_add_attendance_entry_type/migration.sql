-- CreateTable
CREATE TABLE "attendance_entry_type" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "effectOnSalary" VARCHAR(20),
    "approved" DOUBLE PRECISION,
    "unapproved" DOUBLE PRECISION,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "customFields" JSONB DEFAULT '{}',
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),

    CONSTRAINT "attendance_entry_type_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_entry_type_name_idx" ON "attendance_entry_type"("name");

-- CreateIndex
CREATE INDEX "attendance_entry_type_effectOnSalary_idx" ON "attendance_entry_type"("effectOnSalary");

-- CreateIndex
CREATE INDEX "attendance_entry_type_status_idx" ON "attendance_entry_type"("status");

-- CreateIndex
CREATE INDEX "attendance_entry_type_deletedAt_idx" ON "attendance_entry_type"("deletedAt");

-- CreateIndex
CREATE INDEX "attendance_entry_type_createdAt_idx" ON "attendance_entry_type"("createdAt");

-- Seed Attendance Entry Type permissions idempotently
INSERT INTO "UserPermission" ("id", "slug", "name", "description", "createdAt")
VALUES
    ('b5e71a02-9d4f-4e2b-ac22-000000000001', 'attendance-entry-type.list', 'Attendance Entry Type List', 'Permission to list attendance entry types.', CURRENT_TIMESTAMP),
    ('b5e71a02-9d4f-4e2b-ac22-000000000002', 'attendance-entry-type.view', 'View Attendance Entry Types', 'Permission to view attendance entry types.', CURRENT_TIMESTAMP),
    ('b5e71a02-9d4f-4e2b-ac22-000000000003', 'attendance-entry-type.manage', 'Manage Attendance Entry Types', 'Permission to create and manage attendance entry types.', CURRENT_TIMESTAMP),
    ('b5e71a02-9d4f-4e2b-ac22-000000000004', 'attendance-entry-type.edit', 'Edit Attendance Entry Type', 'Permission to edit attendance entry type details.', CURRENT_TIMESTAMP),
    ('b5e71a02-9d4f-4e2b-ac22-000000000005', 'attendance-entry-type.delete', 'Delete Attendance Entry Type', 'Permission to delete attendance entry types.', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Grant Attendance Entry Type permissions to superadmin and owner roles if present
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
    'attendance-entry-type.list',
    'attendance-entry-type.view',
    'attendance-entry-type.manage',
    'attendance-entry-type.edit',
    'attendance-entry-type.delete'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- Wire existing "Entry Type" menu entry under Human Resource -> Attendance (or create if missing)
UPDATE "Menu" AS m
SET
    "slug" = 'attendance-entry-type',
    "path" = '/hr/attendance-entry-type',
    "permission" = 'attendance-entry-type.list',
    "status" = true,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE m."parentId" = parent."id"
  AND LOWER(TRIM(parent."title")) = 'attendance'
  AND LOWER(TRIM(m."title")) = 'entry type'
  AND (m."slug" IS NULL OR m."path" IS NULL OR LOWER(m."slug") = 'attendance-entry-type');

INSERT INTO "Menu" ("id", "title", "slug", "path", "parentId", "permission", "sortOrder", "status", "menuType", "target", "createdAt", "updatedAt")
SELECT
    'b5e71a02-9d4f-4e2b-ac22-000000000101',
    'Entry Type',
    'attendance-entry-type',
    '/hr/attendance-entry-type',
    parent."id",
    'attendance-entry-type.list',
    0,
    true,
    'item',
    '_self',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE LOWER(TRIM(parent."title")) = 'attendance'
  AND NOT EXISTS (
    SELECT 1 FROM "Menu" WHERE LOWER("slug") = 'attendance-entry-type'
  )
LIMIT 1;
