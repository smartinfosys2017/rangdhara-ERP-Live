-- Safely add departmentId to StaffUser if it does not already exist.
ALTER TABLE "StaffUser"
ADD COLUMN IF NOT EXISTS "departmentId" TEXT;