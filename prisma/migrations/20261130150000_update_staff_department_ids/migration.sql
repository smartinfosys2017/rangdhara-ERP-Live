ALTER TABLE "StaffUser"
ADD COLUMN "departmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "StaffUser"
SET "departmentIds" = ARRAY["departmentId"]
WHERE "departmentId" IS NOT NULL
  AND "departmentId" <> '';

ALTER TABLE "StaffUser"
DROP COLUMN "departmentId";