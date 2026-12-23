'use client';

import { format } from 'date-fns';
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

  return typeof value === 'object' && !Array.isArray(value) ? value : {};
};

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const formatEntryDate = (value) => {
  if (!value) return '-';
  const dateStr = String(value).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(`${dateStr}T00:00:00`);
    return Number.isNaN(d.getTime()) ? dateStr : format(d, 'dd MMM yyyy');
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '-' : format(d, 'dd MMM yyyy');
};

const formatEntryTime = (value) => {
  if (!value) return '-';
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value).trim());
  if (!match) return String(value);
  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${minutes} ${period}`;
};

const ViewField = ({ label, value }) => (
  <div className="space-y-1">
    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </div>
    <div className="text-sm font-medium break-words">
      {value !== null && value !== undefined && value !== '' ? value : '-'}
    </div>
  </div>
);

const EmployeeAttendanceEntryViewDialog = ({ open, closeDialog, entry }) => {
  if (!entry) {
    return null;
  }

  const customFields = parseCustomFields(entry.customFields);
  const customFieldEntries = Object.entries(customFields);
  const details = entry.employeeDetails || {};
  const isApproved = entry.status === 'Approved';

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          closeDialog();
        }
      }}
    >
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Employee Attendance Entry Details</DialogTitle>
          <DialogDescription>
            View employee attendance entry information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <ViewField label="Entry ID" value={`#${entry.id}`} />

              <ViewField
                label="Status"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={isApproved ? 'success' : 'destructive'}
                  >
                    {entry.status || 'Approved'}
                  </Badge>
                }
              />

              <ViewField
                label="Employee Name"
                value={entry.employeeName || details.fullName || '-'}
              />

              <ViewField
                label="Employee Code"
                value={entry.employeeCode || details.empcode || '-'}
              />

              <ViewField
                label="Department"
                value={entry.employeeDepartment || details.department || '-'}
              />

              <ViewField
                label="Designation"
                value={entry.employeeDesignation || details.designation || '-'}
              />

              <ViewField
                label="Shift"
                value={entry.employeeShift || details.shift || '-'}
              />

              <ViewField
                label="Mobile / Email"
                value={
                  [
                    entry.employeeMobile || details.mobile,
                    entry.employeeEmail || details.emailId,
                  ]
                    .filter((v) => v && v !== '-')
                    .join(' • ') || '-'
                }
              />

              <ViewField
                label="Entry Type"
                value={entry.entryTypeName || '-'}
              />

              <ViewField
                label="Date"
                value={formatEntryDate(entry.entryDateStr || entry.entryDate)}
              />

              <ViewField
                label="Time"
                value={formatEntryTime(entry.entryTime)}
              />

              <div className="sm:col-span-2">
                <ViewField label="Comment" value={entry.comment} />
              </div>

              <ViewField
                label="Created Date"
                value={
                  entry.createdAt
                    ? formatDateTime(new Date(entry.createdAt))
                    : '-'
                }
              />

              <ViewField
                label="Created By"
                value={entry.createdByName || '-'}
              />

              <ViewField
                label="Updated Date"
                value={
                  entry.updatedAt
                    ? formatDateTime(new Date(entry.updatedAt))
                    : '-'
                }
              />

              <ViewField
                label="Updated By"
                value={entry.updatedByName || '-'}
              />
            </div>

            {customFieldEntries.length > 0 && (
              <>
                <div className="w-full border-t border-border" />

                <div className="w-full">
                  <h3 className="mb-4 text-sm font-semibold">Custom Fields</h3>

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
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EmployeeAttendanceEntryViewDialog;
