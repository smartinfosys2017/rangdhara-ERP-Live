'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiRefreshLine,
} from '@remixicon/react';
import { toast } from 'sonner';
import { CalendarDays, Minus, Plus } from 'lucide-react';

import { Alert, AlertIcon, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SelectSearch } from '@/components/ui/select-search';
import { Textarea } from '@/components/ui/textarea';

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from '../../custom-fields/import-custom-fields';

const API = {
  dropdowns: '/api/hr/employee-attendance-entry?type=dropdowns',
  employeeDetails: '/api/hr/employee-attendance-entry?type=employee-details',
  entries: '/api/hr/employee-attendance-entry',
};

const getToday = () => format(new Date(), 'yyyy-MM-dd');

const createEntry = (previous = null) => ({
  rowId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  employeeId: '',
  employeeDetails: null,
  entryTypeId: previous?.entryTypeId || '',
  entryDate: previous?.entryDate || getToday(),
  entryTime: '',
  comment: '',
  status: previous?.status || 'Approved',
  customFields: {},
});

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: 'top-center' },
  );
};

const showErrorToast = (message) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: 'top-center' },
  );
};

export default function EmployeeAttendanceEntryBulkDialog({
  open,
  closeDialog,
  onSuccess,
}) {
  const [entries, setEntries] = useState(() => [createEntry()]);
  const [errors, setErrors] = useState({});
  const [saveErrors, setSaveErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [employees, setEmployees] = useState([]);
  const [entryTypes, setEntryTypes] = useState([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingEmployeeByRow, setLoadingEmployeeByRow] = useState({});

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);

  const selectedCustomFieldDefinitions = useMemo(
    () =>
      customFieldDefinitions.filter(
        (field) => field?.slug && field.isSelected !== false,
      ),
    [customFieldDefinitions],
  );

  const loadDropdowns = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoadingDropdowns(true);
      }

      const response = await fetch(API.dropdowns, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || 'Failed to load dropdowns.');
      }

      setEmployees(
        Array.isArray(result.data?.employees) ? result.data.employees : [],
      );
      setEntryTypes(
        Array.isArray(result.data?.entryTypes) ? result.data.entryTypes : [],
      );

      if (isRefresh) {
        showSuccessToast('Dropdowns refreshed successfully.');
      }
    } catch (error) {
      console.error('BULK ATTENDANCE DROPDOWNS ERROR:', error);
      showErrorToast(error?.message || 'Failed to load dropdowns.');
    } finally {
      setLoadingDropdowns(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    setEntries([createEntry()]);
    setErrors({});
    setSaveErrors({});
    setLoadingEmployeeByRow({});
    void loadDropdowns(false);
  }, [open, loadDropdowns]);

  const employeeOptions = useMemo(
    () =>
      employees.map((emp) => {
        const label =
          emp.empcode && emp.empcode !== '-'
            ? `${emp.fullName} (${emp.empcode})`
            : emp.fullName;
        return {
          value: String(emp.id),
          label,
          title: label,
        };
      }),
    [employees],
  );

  const entryTypeOptions = useMemo(
    () =>
      entryTypes
        .filter((et) => et.status !== false)
        .map((et) => {
          const label = et.effectOnSalary
            ? `${et.name} (${et.effectOnSalary})`
            : et.name;
          return {
            value: String(et.id),
            label,
            title: label,
          };
        }),
    [entryTypes],
  );

  const updateEntry = (rowId, field, value) => {
    setEntries((prev) =>
      prev.map((entry) =>
        entry.rowId === rowId ? { ...entry, [field]: value } : entry,
      ),
    );

    setErrors((prev) => ({
      ...prev,
      [rowId]: {
        ...(prev[rowId] || {}),
        [field]: '',
      },
    }));

    setSaveErrors((prev) => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  };

  // Dynamic fetch on selection Employee Name for each row
  const handleEmployeeChange = async (rowId, employeeId) => {
    const cached = employees.find(
      (emp) => String(emp.id) === String(employeeId),
    );

    setEntries((prev) =>
      prev.map((entry) =>
        entry.rowId === rowId
          ? {
              ...entry,
              employeeId: employeeId || '',
              employeeDetails: employeeId ? cached || null : null,
            }
          : entry,
      ),
    );

    setErrors((prev) => ({
      ...prev,
      [rowId]: {
        ...(prev[rowId] || {}),
        employeeId: '',
      },
    }));

    setSaveErrors((prev) => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });

    if (!employeeId) return;

    try {
      setLoadingEmployeeByRow((prev) => ({ ...prev, [rowId]: true }));

      const response = await fetch(
        `${API.employeeDetails}&employeeId=${encodeURIComponent(employeeId)}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
        },
      );
      const result = await response.json().catch(() => ({}));

      if (response.ok && result.success && result.data) {
        setEntries((prev) =>
          prev.map((entry) =>
            entry.rowId === rowId &&
            String(entry.employeeId) === String(employeeId)
              ? { ...entry, employeeDetails: result.data }
              : entry,
          ),
        );
      }
    } catch (error) {
      console.error('BULK DYNAMIC EMPLOYEE FETCH ERROR:', error);
    } finally {
      setLoadingEmployeeByRow((prev) => ({ ...prev, [rowId]: false }));
    }
  };

  const addEntryAfter = (rowId) => {
    setEntries((prev) => {
      const index = prev.findIndex((entry) => entry.rowId === rowId);
      if (index === -1) return prev;
      const previous = prev[index];
      const next = [...prev];
      next.splice(index + 1, 0, createEntry(previous));
      return next;
    });
  };

  const removeEntry = (rowId) => {
    if (entries.length <= 1) {
      setEntries([createEntry()]);
      setErrors({});
      setSaveErrors({});
      return;
    }

    setEntries((prev) => prev.filter((entry) => entry.rowId !== rowId));

    [setErrors, setSaveErrors, setLoadingEmployeeByRow].forEach((setter) => {
      setter((prev) => {
        const next = { ...prev };
        delete next[rowId];
        return next;
      });
    });
  };

  const validateEntries = (entriesToValidate) => {
    const newErrors = {};
    let valid = true;

    entriesToValidate.forEach((entry) => {
      const rowErrors = {};

      if (!entry.employeeId) {
        rowErrors.employeeId = true;
      }

      if (!entry.entryTypeId) {
        rowErrors.entryTypeId = true;
      }

      if (!entry.entryDate) {
        rowErrors.entryDate = true;
      }

      if (entry.status !== 'Approved' && entry.status !== 'Unapproved') {
        rowErrors.status = true;
      }

      const missingCustomFields = validateRequiredCustomFields(
        selectedCustomFieldDefinitions,
        entry.customFields || {},
      );

      if (missingCustomFields.length > 0) {
        rowErrors.customFields = missingCustomFields;
      }

      if (Object.keys(rowErrors).length > 0) {
        valid = false;
        newErrors[entry.rowId] = rowErrors;
      }
    });

    setErrors(newErrors);

    if (!valid) {
      showErrorToast(
        'Please complete the required attendance details in every entry.',
      );
    }

    return valid;
  };

  const resetForm = () => {
    setEntries([createEntry()]);
    setErrors({});
    setSaveErrors({});
    setLoadingEmployeeByRow({});
  };

  const handleClose = () => {
    if (saving) return;
    resetForm();
    closeDialog?.();
  };

  const handleSaveAll = async () => {
    if (saving || loadingDropdowns) return;

    if (!validateEntries(entries)) {
      return;
    }

    const payloadEntries = entries.map((entry) => ({
      rowId: entry.rowId,
      employeeId: String(entry.employeeId),
      entryTypeId: String(entry.entryTypeId),
      entryDate: entry.entryDate?.slice(0, 10),
      entryTime: entry.entryTime ? entry.entryTime.trim() : null,
      comment: entry.comment?.trim() || null,
      status: entry.status || 'Approved',
      customFields: entry.customFields || {},
    }));

    setSaving(true);

    try {
      const response = await fetch(API.entries, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bulk: true,
          entries: payloadEntries,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success !== true) {
        throw new Error(
          result.message || 'Bulk attendance entry save failed.',
        );
      }

      if (!Array.isArray(result.results)) {
        throw new Error('Invalid bulk attendance entry response.');
      }

      const successfulRows = result.results.filter(
        (row) => row.success === true,
      );
      const failedRows = result.results.filter((row) => row.success !== true);

      const successfulIds = new Set(
        successfulRows
          .map((row) => row.rowId)
          .filter(Boolean)
          .map(String),
      );

      if (failedRows.length === 0) {
        if (Array.isArray(result.data) && result.data.length > 0) {
          await onSuccess?.(result.data);
        }

        showSuccessToast(
          `${successfulRows.length} attendance ${
            successfulRows.length === 1 ? 'entry' : 'entries'
          } added successfully.`,
        );

        resetForm();
        closeDialog?.();
        return;
      }

      // Partial success or failure
      const errorMap = {};
      failedRows.forEach((row) => {
        if (row.rowId) {
          errorMap[row.rowId] = row.message || 'Unable to save this entry.';
        }
      });
      setSaveErrors(errorMap);

      if (successfulIds.size > 0) {
        await onSuccess?.(
          Array.isArray(result.data) ? result.data : [],
        );

        setEntries((prev) => {
          const remaining = prev.filter(
            (entry) => !successfulIds.has(String(entry.rowId)),
          );
          return remaining.length > 0 ? remaining : [createEntry()];
        });

        setErrors((prev) => {
          const next = { ...prev };
          successfulIds.forEach((id) => delete next[id]);
          return next;
        });

        showSuccessToast(
          `${successfulIds.size} attendance ${
            successfulIds.size === 1 ? 'entry' : 'entries'
          } saved successfully.`,
        );
      }

      showErrorToast(
        `${failedRows.length} ${
          failedRows.length === 1 ? 'entry' : 'entries'
        } failed. Please correct the respective entries and try again.`,
      );
    } catch (error) {
      console.error('BULK ATTENDANCE ENTRY ERROR:', error);
      showErrorToast(
        error.message || 'Something went wrong while saving entries.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-1rem)] max-w-[1500px] max-h-[94vh] flex-col gap-0 overflow-hidden px-4 sm:px-6"
        variant="fullscreen"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <DialogTitle className="flex items-center gap-1">
                Bulk Employee Attendance Entry
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  disabled={loadingDropdowns || refreshing}
                  onClick={() => void loadDropdowns(true)}
                  title="Refresh options"
                >
                  <RiRefreshLine
                    className={`size-4 ${refreshing ? 'animate-spin' : ''}`}
                  />
                </Button>
              </DialogTitle>

              <DialogDescription>
                Add and manage multiple independent employee attendance entries.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-1 pe-1">
          <DialogBody className="w-full min-w-0 max-w-full space-y-2">
            <div className="flex w-full min-w-0 overflow-hidden rounded-md border border-border bg-card shadow-xs">
              {/* SCROLLABLE HEADER + ALL INPUT ROWS */}
              <ScrollArea type="always" className="min-w-0 flex-1 pb-3">
                <div className="w-max min-w-full">
                  {/* COMMON HEADER */}
                  <div className="flex h-[42px] items-center gap-3 border-b bg-muted/50 px-2">
                    <div className="w-[220px] shrink-0 text-xs font-semibold">
                      Employee Name <span className="text-destructive">*</span>
                    </div>
                    <div className="w-[110px] shrink-0 text-xs font-semibold">
                      Emp Code
                    </div>
                    <div className="w-[140px] shrink-0 text-xs font-semibold">
                      Department
                    </div>
                    <div className="w-[140px] shrink-0 text-xs font-semibold">
                      Designation
                    </div>
                    <div className="w-[120px] shrink-0 text-xs font-semibold">
                      Shift
                    </div>
                    <div className="w-[190px] shrink-0 text-xs font-semibold">
                      Entry Type <span className="text-destructive">*</span>
                    </div>
                    <div className="w-[170px] shrink-0 text-xs font-semibold">
                      Date <span className="text-destructive">*</span>
                    </div>
                    <div className="w-[130px] shrink-0 text-xs font-semibold">
                      Time
                    </div>
                    <div className="w-[220px] shrink-0 text-xs font-semibold">
                      Comment
                    </div>
                    <div className="w-[140px] shrink-0 text-xs font-semibold">
                      Status <span className="text-destructive">*</span>
                    </div>
                    {selectedCustomFieldDefinitions.map((field) => (
                      <div
                        key={field.id}
                        className="w-[180px] shrink-0 text-xs font-semibold"
                      >
                        {field.name || field.label || field.slug}
                        {field.required && (
                          <span className="ml-1 text-destructive">*</span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* DYNAMIC INPUT ROWS */}
                  {entries.map((entry) => {
                    const rowErrors = errors[entry.rowId] || {};
                    const details = entry.employeeDetails;
                    const isLoadingEmp = Boolean(
                      loadingEmployeeByRow[entry.rowId],
                    );

                    return (
                      <div
                        key={entry.rowId}
                        className="flex h-[70px] min-h-[70px] max-h-[70px] flex-col justify-center border-b last:border-b-0"
                      >
                        {/* RESERVE ERROR AREA */}
                        <div className="flex h-5 min-h-5 shrink-0 items-center overflow-hidden px-1">
                          {saveErrors[entry.rowId] && (
                            <div className="flex items-center gap-2 text-xs text-destructive">
                              <RiErrorWarningFill className="size-4 shrink-0" />
                              <span className="font-medium">
                                Unable to save this entry:
                              </span>
                              <span>{saveErrors[entry.rowId]}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex min-h-[30px] items-start gap-3 px-2">
                          {/* EMPLOYEE NAME */}
                          <div className="w-[220px] shrink-0">
                            <SelectSearch
                              options={employeeOptions}
                              value={entry.employeeId}
                              onValueChange={(value) =>
                                void handleEmployeeChange(entry.rowId, value)
                              }
                              placeholder="Select employee"
                              searchPlaceholder="Search employee..."
                              emptyMessage="No employees found."
                              disabled={loadingDropdowns || saving}
                              triggerClassName={`h-9 text-xs ${
                                rowErrors.employeeId ? '!border-destructive' : ''
                              }`}
                            />
                          </div>

                          {/* DYNAMIC FETCHED EMPLOYEE DETAILS */}
                          <div className="flex h-9 w-[110px] shrink-0 items-center rounded-md border bg-muted/40 px-2.5 text-xs text-muted-foreground">
                            <span className="truncate">
                              {isLoadingEmp
                                ? 'Loading...'
                                : details?.empcode || '-'}
                            </span>
                          </div>

                          <div className="flex h-9 w-[140px] shrink-0 items-center rounded-md border bg-muted/40 px-2.5 text-xs text-muted-foreground">
                            <span
                              className="truncate"
                              title={details?.department || '-'}
                            >
                              {isLoadingEmp
                                ? 'Loading...'
                                : details?.department || '-'}
                            </span>
                          </div>

                          <div className="flex h-9 w-[140px] shrink-0 items-center rounded-md border bg-muted/40 px-2.5 text-xs text-muted-foreground">
                            <span
                              className="truncate"
                              title={details?.designation || '-'}
                            >
                              {isLoadingEmp
                                ? 'Loading...'
                                : details?.designation || '-'}
                            </span>
                          </div>

                          <div className="flex h-9 w-[120px] shrink-0 items-center rounded-md border bg-muted/40 px-2.5 text-xs text-muted-foreground">
                            <span
                              className="truncate"
                              title={details?.shift || '-'}
                            >
                              {isLoadingEmp
                                ? 'Loading...'
                                : details?.shift || '-'}
                            </span>
                          </div>

                          {/* ENTRY TYPE */}
                          <div className="w-[190px] shrink-0">
                            <SelectSearch
                              options={entryTypeOptions}
                              value={entry.entryTypeId}
                              onValueChange={(value) =>
                                updateEntry(entry.rowId, 'entryTypeId', value)
                              }
                              placeholder="Select entry type"
                              searchPlaceholder="Search entry type..."
                              emptyMessage="No entry types found."
                              disabled={loadingDropdowns || saving}
                              triggerClassName={`h-9 text-xs ${
                                rowErrors.entryTypeId
                                  ? '!border-destructive'
                                  : ''
                              }`}
                            />
                          </div>

                          {/* DATE */}
                          <div className="w-[170px] shrink-0">
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={saving}
                                  className={`h-9 w-full justify-start text-left text-xs font-normal ${
                                    rowErrors.entryDate
                                      ? 'border-destructive'
                                      : ''
                                  }`}
                                >
                                  <CalendarDays className="mr-2 size-4 shrink-0" />
                                  <span className="truncate">
                                    {entry.entryDate
                                      ? format(
                                          new Date(
                                            `${entry.entryDate.slice(0, 10)}T00:00:00`,
                                          ),
                                          'dd MMM yyyy',
                                        )
                                      : 'Select date'}
                                  </span>
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent
                                className="w-auto p-0"
                                align="start"
                              >
                                <Calendar
                                  mode="single"
                                  selected={
                                    entry.entryDate
                                      ? new Date(
                                          `${entry.entryDate.slice(0, 10)}T00:00:00`,
                                        )
                                      : undefined
                                  }
                                  onSelect={(date) =>
                                    updateEntry(
                                      entry.rowId,
                                      'entryDate',
                                      date ? format(date, 'yyyy-MM-dd') : '',
                                    )
                                  }
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>

                          {/* TIME (OPTIONAL) */}
                          <div className="w-[130px] shrink-0">
                            <Input
                              type="time"
                              value={entry.entryTime}
                              disabled={saving}
                              onChange={(event) =>
                                updateEntry(
                                  entry.rowId,
                                  'entryTime',
                                  event.target.value,
                                )
                              }
                              className="h-9 text-xs"
                            />
                          </div>

                          {/* COMMENT */}
                          <div className="w-[220px] shrink-0">
                            <Textarea
                              value={entry.comment}
                              placeholder="Enter comment..."
                              rows={1}
                              disabled={saving}
                              onChange={(event) =>
                                updateEntry(
                                  entry.rowId,
                                  'comment',
                                  event.target.value,
                                )
                              }
                              className="min-h-9 resize-y text-xs"
                            />
                          </div>

                          {/* STATUS (Approved / Unapproved) */}
                          <div className="w-[140px] shrink-0">
                            <Select
                              value={entry.status || 'Approved'}
                              onValueChange={(value) =>
                                updateEntry(entry.rowId, 'status', value)
                              }
                              disabled={saving}
                            >
                              <SelectTrigger
                                className={`h-9 text-xs ${
                                  rowErrors.status ? 'border-destructive' : ''
                                }`}
                              >
                                <SelectValue placeholder="Status" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Approved">Approved</SelectItem>
                                <SelectItem value="Unapproved">
                                  Unapproved
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {/* CUSTOM FIELDS */}
                          <div className="w-max shrink-0 space-y-1">
                            <DepartmentCustomFields
                              moduleKey="employee-attendance-entry"
                              moduleField="human_resource"
                              layout="horizontal-6"
                              allowFieldSelection={false}
                              showLabels={false}
                              values={entry.customFields || {}}
                              onChange={(values) =>
                                updateEntry(entry.rowId, 'customFields', values)
                              }
                              onFieldsLoaded={setCustomFieldDefinitions}
                            />

                            {Array.isArray(rowErrors.customFields) &&
                              rowErrors.customFields.length > 0 && (
                                <p className="text-xs text-destructive">
                                  Required: {rowErrors.customFields.join(', ')}
                                </p>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <ScrollBar
                  orientation="horizontal"
                  className="h-3 rounded-full bg-gray-100 [&>div]:bg-gray-300 hover:[&>div]:bg-gray-400 dark:bg-muted/50 dark:[&>div]:bg-gray-600"
                />
                <ScrollBar
                  orientation="vertical"
                  className="w-3 rounded-full bg-gray-100 [&>div]:bg-gray-300 hover:[&>div]:bg-gray-400 dark:bg-muted/50 dark:[&>div]:bg-gray-600"
                />
              </ScrollArea>

              {/* FIXED ACTION COLUMN */}
              <div className="z-10 w-[70px] shrink-0 border-l bg-card">
                <div className="flex h-[42px] items-center justify-center border-b bg-muted/50 px-2 text-xs font-semibold">
                  Action
                </div>

                {entries.map((entry, index) => (
                  <div
                    key={entry.rowId}
                    className="flex h-[70px] min-h-[70px] max-h-[70px] items-center justify-center gap-1 border-b px-1 last:border-b-0"
                  >
                    {index > 0 && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="size-7 shrink-0"
                        title="Remove Entry"
                        onClick={() => removeEntry(entry.rowId)}
                        disabled={saving}
                      >
                        <Minus className="size-3" />
                      </Button>
                    )}

                    {index === entries.length - 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-7 shrink-0"
                        title="Add Entry"
                        onClick={() => addEntryAfter(entry.rowId)}
                        disabled={saving}
                      >
                        <Plus className="size-3" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </DialogBody>
        </div>

        {/* FOOTER */}
        <DialogFooter className="gap-2 border-t pt-4">
          <div className="flex items-center text-sm text-muted-foreground">
            No of total entries ({entries.length})
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={saving}
          >
            Cancel
          </Button>

          <Button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || loadingDropdowns}
          >
            {saving
              ? 'Saving Entries...'
              : loadingDropdowns
                ? 'Loading...'
                : 'Save All Entries'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
