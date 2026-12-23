'use client';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';

import { formatDateTime } from '@/lib/helpers';

// ======================================================
// HELPERS
// ======================================================

const parseCustomFields = (value) => {
  if (!value) return {};

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);

      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
};

const formatCustomFieldLabel = (key) => {
  return String(key)
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : '-';
  }

  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
};

const formatDepartmentRoles = (department) => {
  const names = (department?.roles || [])
    .map((role) => role?.name)
    .filter(Boolean);

  return names.length ? names.join(', ') : '-';
};

const formatDepartmentStaff = (department) => {
  const names = (department?.staff || [])
    .map(
      (person) =>
        person?.name ||
        person?.fullName ||
        [person?.firstName, person?.lastName].filter(Boolean).join(' ') ||
        person?.email ||
        '',
    )
    .filter(Boolean);

  return names.length ? names.join(', ') : '-';
};

const formatAssignedUsers = (department) => {
  const names = (department?.assignedUsers || [])
    .map(
      (user) =>
        user?.name ||
        [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
        user?.email ||
        '',
    )
    .filter(Boolean);

  return names.length ? names.join(', ') : '-';
};

// ======================================================
// REUSABLE FIELD
// ======================================================

const ViewField = ({ label, value }) => (
  <div className="space-y-1">
    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </div>

    <div className="text-sm font-medium break-words">
      {value || '-'}
    </div>
  </div>
);

// ======================================================
// COMPONENT
// ======================================================

const DepartmentViewDialog = ({
  open,
  closeDialog,
  department,
}) => {
  if (!department) {
    return null;
  }

  const customFields = parseCustomFields(department.customFields);

  const customFieldEntries = Object.entries(customFields);

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          closeDialog();
        }
      }}
    >
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            Department Details
          </DialogTitle>

          <DialogDescription>
            View department information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">

              {/* ID */}
              <ViewField
                label="Department ID"
                value={`#${department.id}`}
              />

              {/* NAME */}
              <ViewField
                label="Department Name"
                value={department.name}
              />

              {/* PARENT DEPARTMENT */}
              <ViewField
                label="Parent Department"
                value={
                  department.parentName ||
                  (department.parentId ? '-' : 'Root (No Parent)')
                }
              />

              {/* DESCRIPTION */}
              <div className="sm:col-span-2">
                <ViewField
                  label="Description"
                  value={department.description}
                />
              </div>

              {/* DEPARTMENT EMAIL */}
              <ViewField
                label="Department Email"
                value={department.departmentEmail}
              />

              {/* DEPARTMENT MOBILE */}
              <ViewField
                label="Department Mobile"
                value={department.departmentMobile}
              />

              {/* DEPARTMENT WHATSAPP */}
              <ViewField
                label="Department WhatsApp"
                value={department.departmentWhatsapp}
              />

              {/* ROLE */}
              <ViewField
                label="Role"
                value={formatDepartmentRoles(department)}
              />

              {/* STAFF */}
              <div className="sm:col-span-2">
                <ViewField
                  label="Staff"
                  value={formatDepartmentStaff(department)}
                />
              </div>

              {/* ASSIGN USERS */}
              <div className="sm:col-span-2">
                <ViewField
                  label="Assign Users"
                  value={formatAssignedUsers(department)}
                />
              </div>

              {/* STATUS */}
              <ViewField
                label="Status"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={department.status !== false ? 'success' : 'destructive'}
                  >
                    {department.status !== false ? 'Active' : 'Inactive'}
                  </Badge>
                }
              />

              {/* DEFAULT */}
              <ViewField
                label="Default"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={department.isDefault ? 'success' : 'secondary'}
                  >
                    {department.isDefault ? 'Yes' : 'No'}
                  </Badge>
                }
              />

              {/* SHOW IN TICKET SECTION */}
              <ViewField
                label="Show in Ticket Section"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={
                      department.enableNameInTicketSection
                        ? 'success'
                        : 'secondary'
                    }
                  >
                    {department.enableNameInTicketSection ? 'Yes' : 'No'}
                  </Badge>
                }
              />

              {/* CREATED DATE */}
              <ViewField
                label="Created Date"
                value={
                  department.createdAt
                    ? formatDateTime(new Date(department.createdAt))
                    : '-'
                }
              />

              {/* CREATED BY */}
              <ViewField
                label="Created By"
                value={department.createdByName || department.createdBy?.name || '-'}
              />

              {/* UPDATED DATE */}
              <ViewField
                label="Updated Date"
                value={
                  department.updatedAt
                    ? formatDateTime(new Date(department.updatedAt))
                    : '-'
                }
              />

              {/* UPDATED BY */}
              <ViewField
                label="Updated By"
                value={department.updatedByName || department.updatedBy?.name || '-'}
              />
            </div>
            {/* FULL-WIDTH DIVIDER */}
            {customFieldEntries.length > 0 && (
              <>
                <div className="w-full border-t border-border" />

                {/* CUSTOM FIELDS */}
                <div className="w-full">
                  <h3 className="mb-4 text-sm font-semibold">
                    Custom Fields
                  </h3>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {customFieldEntries.map(([key, value]) => (
                      <ViewField
                        key={key}
                        label={formatCustomFieldLabel(key)}
                        value={formatCustomFieldValue(value)}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

          </div>
        </ScrollArea>

        <DialogFooter className="shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={closeDialog}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DepartmentViewDialog;