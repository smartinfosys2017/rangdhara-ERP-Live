-- CreateTable
CREATE TABLE "employee_attendance_entry" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "entryTypeId" TEXT NOT NULL,
    "entryDate" DATE NOT NULL,
    "entryTime" VARCHAR(10),
    "comment" TEXT,
    "status" VARCHAR(20) NOT NULL DEFAULT 'Approved',
    "customFields" JSONB DEFAULT '{}',
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),

    CONSTRAINT "employee_attendance_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_attendance_entry_employeeId_idx" ON "employee_attendance_entry"("employeeId");

-- CreateIndex
CREATE INDEX "employee_attendance_entry_entryTypeId_idx" ON "employee_attendance_entry"("entryTypeId");

-- CreateIndex
CREATE INDEX "employee_attendance_entry_entryDate_idx" ON "employee_attendance_entry"("entryDate");

-- CreateIndex
CREATE INDEX "employee_attendance_entry_status_idx" ON "employee_attendance_entry"("status");

-- CreateIndex
CREATE INDEX "employee_attendance_entry_deletedAt_idx" ON "employee_attendance_entry"("deletedAt");

-- CreateIndex
CREATE INDEX "employee_attendance_entry_createdAt_idx" ON "employee_attendance_entry"("createdAt");

-- AddForeignKey
ALTER TABLE "employee_attendance_entry" ADD CONSTRAINT "employee_attendance_entry_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_attendance_entry" ADD CONSTRAINT "employee_attendance_entry_entryTypeId_fkey" FOREIGN KEY ("entryTypeId") REFERENCES "attendance_entry_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed Employee Attendance Entry permissions idempotently
INSERT INTO "UserPermission" ("id", "slug", "name", "description", "createdAt")
VALUES
    ('c6f82b13-0e5a-4f3c-bd33-000000000001', 'employee-attendance-entry.list', 'Employee Attendance Entry List', 'Permission to list employee attendance entries.', CURRENT_TIMESTAMP),
    ('c6f82b13-0e5a-4f3c-bd33-000000000002', 'employee-attendance-entry.view', 'View Employee Attendance Entries', 'Permission to view employee attendance entries.', CURRENT_TIMESTAMP),
    ('c6f82b13-0e5a-4f3c-bd33-000000000003', 'employee-attendance-entry.manage', 'Manage Employee Attendance Entries', 'Permission to create and manage employee attendance entries.', CURRENT_TIMESTAMP),
    ('c6f82b13-0e5a-4f3c-bd33-000000000004', 'employee-attendance-entry.edit', 'Edit Employee Attendance Entry', 'Permission to edit employee attendance entry details.', CURRENT_TIMESTAMP),
    ('c6f82b13-0e5a-4f3c-bd33-000000000005', 'employee-attendance-entry.delete', 'Delete Employee Attendance Entry', 'Permission to delete employee attendance entries.', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Grant Employee Attendance Entry permissions to superadmin and owner roles if present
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
    'employee-attendance-entry.list',
    'employee-attendance-entry.view',
    'employee-attendance-entry.manage',
    'employee-attendance-entry.edit',
    'employee-attendance-entry.delete'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- Wire existing "Entry" menu entry under Human Resource -> Attendance (or create if missing)
UPDATE "Menu" AS m
SET
    "slug" = 'employee-attendance-entry',
    "path" = '/hr/employee-attendance-entry',
    "permission" = 'employee-attendance-entry.list',
    "status" = true,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE m."parentId" = parent."id"
  AND LOWER(TRIM(parent."title")) = 'attendance'
  AND LOWER(TRIM(m."title")) = 'entry'
  AND (m."slug" IS NULL OR m."path" IS NULL OR LOWER(m."slug") = 'employee-attendance-entry');

INSERT INTO "Menu" ("id", "title", "slug", "path", "parentId", "permission", "sortOrder", "status", "menuType", "target", "createdAt", "updatedAt")
SELECT
    'c6f82b13-0e5a-4f3c-bd33-000000000101',
    'Entry',
    'employee-attendance-entry',
    '/hr/employee-attendance-entry',
    parent."id",
    'employee-attendance-entry.list',
    1,
    true,
    'item',
    '_self',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Menu" AS parent
WHERE LOWER(TRIM(parent."title")) = 'attendance'
  AND NOT EXISTS (
    SELECT 1 FROM "Menu" WHERE LOWER("slug") = 'employee-attendance-entry'
  )
LIMIT 1;
