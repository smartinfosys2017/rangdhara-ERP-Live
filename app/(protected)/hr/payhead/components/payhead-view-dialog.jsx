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

const ViewField = ({ label, value }) => (
  <div className="space-y-1">
    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </div>
    <div className="text-sm font-medium break-words">{value || '-'}</div>
  </div>
);

const PayHeadViewDialog = ({ open, closeDialog, payHead }) => {
  if (!payHead) {
    return null;
  }

  const customFields = parseCustomFields(payHead.customFields);
  const customFieldEntries = Object.entries(customFields);

  const unitLabel =
    payHead.unitLabel ||
    (payHead.unit?.unitName
      ? payHead.unit.abbreviation
        ? `${payHead.unit.unitName} (${payHead.unit.abbreviation})`
        : payHead.unit.unitName
      : '-');

  const payHeadTypeName =
    payHead.payHeadTypeName || payHead.payHeadType?.name || '-';

  const effect = payHead.payHeadType?.effectOnTotalSalary;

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
          <DialogTitle>PayHead Details</DialogTitle>
          <DialogDescription>View PayHead information.</DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <ViewField label="PayHead ID" value={`#${payHead.id}`} />

              <ViewField label="PayHead Name" value={payHead.name} />

              <ViewField
                label="PayHead Type"
                value={
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{payHeadTypeName}</span>
                    {effect && (
                      <Badge
                        size="sm"
                        appearance="light"
                        variant={
                          effect === '+'
                            ? 'success'
                            : effect === '-'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {effect === 'neutral' ? 'Neutral' : effect}
                      </Badge>
                    )}
                  </div>
                }
              />

              <ViewField label="Unit Of Measure" value={unitLabel} />

              <ViewField
                label="PayHead Entry Type"
                value={
                  <Badge size="sm" appearance="light" variant="secondary">
                    {payHead.payHeadEntryType || '-'}
                  </Badge>
                }
              />

              <ViewField
                label="Status"
                value={
                  <Badge
                    size="sm"
                    appearance="light"
                    variant={
                      payHead.status !== false ? 'success' : 'destructive'
                    }
                  >
                    {payHead.status !== false ? 'Active' : 'Inactive'}
                  </Badge>
                }
              />

              <div className="sm:col-span-2">
                <ViewField label="Description" value={payHead.description} />
              </div>

              <ViewField
                label="Created Date"
                value={
                  payHead.createdAt
                    ? formatDateTime(new Date(payHead.createdAt))
                    : '-'
                }
              />

              <ViewField
                label="Created By"
                value={payHead.createdByName || '-'}
              />

              <ViewField
                label="Updated Date"
                value={
                  payHead.updatedAt
                    ? formatDateTime(new Date(payHead.updatedAt))
                    : '-'
                }
              />

              <ViewField
                label="Updated By"
                value={payHead.updatedByName || '-'}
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

export default PayHeadViewDialog;
