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

const formatCustomFieldLabel = (key) => {
  return String(key)
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const getEffectBadge = (effect) => {
  if (effect === 'Addition') {
    return (
      <Badge size="sm" appearance="light" variant="success">
        Addition
      </Badge>
    );
  }
  if (effect === 'Deduction') {
    return (
      <Badge size="sm" appearance="light" variant="destructive">
        Deduction
      </Badge>
    );
  }
  return '-';
};

const formatNumberValue = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  return String(value);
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

const AttendanceEntryTypeViewDialog = ({ open, closeDialog, entryType }) => {
  if (!entryType) {
    return null;
  }

  const customFields = parseCustomFields(entryType.customFields);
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
          <DialogTitle>Entry Type Details</DialogTitle>
          <DialogDescription>
            View attendance entry type information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <ViewField label="Entry Type ID" value={`#${entryType.id}`} />

              <ViewField label="Entry Type" value={entryType.name} />

              <div className="sm:col-span-2">
                <ViewField label="Description" value={entryType.description} />
              </div>

              <ViewField
                label="Effect On Salary"
                value={getEffectBadge(entryType.effectOnSalary)}
              />

              <ViewField
                label="Status"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={entryType.status !== false ? 'success' : 'destructive'}
                  >
                    {entryType.status !== false ? 'Active' : 'Inactive'}
                  </Badge>
                }
              />

              <ViewField
                label="Approved"
                value={formatNumberValue(entryType.approved)}
              />

              <ViewField
                label="Unapproved"
                value={formatNumberValue(entryType.unapproved)}
              />

              <ViewField
                label="Created Date"
                value={
                  entryType.createdAt
                    ? formatDateTime(new Date(entryType.createdAt))
                    : '-'
                }
              />

              <ViewField
                label="Created By"
                value={entryType.createdByName || '-'}
              />

              <ViewField
                label="Updated Date"
                value={
                  entryType.updatedAt
                    ? formatDateTime(new Date(entryType.updatedAt))
                    : '-'
                }
              />

              <ViewField
                label="Updated By"
                value={entryType.updatedByName || '-'}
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

export default AttendanceEntryTypeViewDialog;
