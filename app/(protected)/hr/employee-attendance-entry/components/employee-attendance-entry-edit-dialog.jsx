'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { RiCheckboxCircleFill, RiErrorWarningFill, RiRefreshLine } from '@remixicon/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { CalendarDays, LoaderCircleIcon, X } from 'lucide-react';

import { apiFetch } from '@/lib/api';

import { Alert, AlertIcon, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SelectSearch } from '@/components/ui/select-search';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from '../../custom-fields/import-custom-fields';

const getToday = () => format(new Date(), 'yyyy-MM-dd');

const getEmptyValues = () => ({
  employeeId: '',
  entryTypeId: '',
  entryDate: getToday(),
  entryTime: '',
  comment: '',
  status: 'Approved',
});

const toFormValues = (entry) => {
  if (!entry) return getEmptyValues();

  const dateStr = entry.entryDateStr
    ? String(entry.entryDateStr).slice(0, 10)
    : entry.entryDate
      ? String(entry.entryDate).slice(0, 10)
      : getToday();

  return {
    employeeId: entry.employeeId ? String(entry.employeeId) : '',
    entryTypeId: entry.entryTypeId ? String(entry.entryTypeId) : '',
    entryDate: dateStr,
    entryTime: entry.entryTime ? String(entry.entryTime) : '',
    comment: entry.comment || '',
    status: entry.status === 'Unapproved' ? 'Unapproved' : 'Approved',
  };
};

const DetailItem = ({ label, value }) => (
  <div className="space-y-0.5">
    <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </div>
    <div className="text-xs font-medium text-foreground break-words">
      {value || '-'}
    </div>
  </div>
);

const EmployeeAttendanceEntryEditDialog = ({
  open,
  closeDialog,
  entry,
  onSuccess,
}) => {
  const queryClient = useQueryClient();

  const [employees, setEmployees] = useState([]);
  const [entryTypes, setEntryTypes] = useState([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);
  const [refreshingDropdowns, setRefreshingDropdowns] = useState(false);

  const [employeeDetails, setEmployeeDetails] = useState(null);
  const [loadingEmployeeDetails, setLoadingEmployeeDetails] = useState(false);
  const [employeeDetailsError, setEmployeeDetailsError] = useState('');

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const form = useForm({
    defaultValues: getEmptyValues(),
    mode: 'onSubmit',
  });

  const selectedEmployeeId = form.watch('employeeId');

  const loadDropdowns = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshingDropdowns(true);
      } else {
        setLoadingDropdowns(true);
      }

      const response = await apiFetch(
        '/api/hr/employee-attendance-entry?type=dropdowns',
        { cache: 'no-store' },
      );
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || 'Failed to load dropdown options.');
      }

      setEmployees(
        Array.isArray(result.data?.employees) ? result.data.employees : [],
      );
      setEntryTypes(
        Array.isArray(result.data?.entryTypes) ? result.data.entryTypes : [],
      );

      if (isRefresh) {
        toast.success('Dropdown options refreshed.');
      }
    } catch (error) {
      console.error('LOAD DROPDOWNS ERROR:', error);
      toast.error(error?.message || 'Failed to load dropdown options.');
    } finally {
      setLoadingDropdowns(false);
      setRefreshingDropdowns(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    form.reset(toFormValues(entry));
    setCustomFields(entry?.customFields ?? {});
    setCustomFieldDefinitions([]);
    setEmployeeDetails(entry?.employeeDetails || null);
    setEmployeeDetailsError('');

    void loadDropdowns(false);
  }, [open, entry, form, loadDropdowns]);

  // Dynamic fetch on selection Employee Name
  useEffect(() => {
    if (!open) return;

    if (!selectedEmployeeId) {
      setEmployeeDetails(null);
      setEmployeeDetailsError('');
      setLoadingEmployeeDetails(false);
      return;
    }

    let cancelled = false;

    const fetchSelectedEmployeeDetails = async () => {
      try {
        setLoadingEmployeeDetails(true);
        setEmployeeDetailsError('');

        const response = await apiFetch(
          `/api/hr/employee-attendance-entry?type=employee-details&employeeId=${encodeURIComponent(
            selectedEmployeeId,
          )}`,
          { cache: 'no-store' },
        );
        const result = await response.json().catch(() => ({}));

        if (cancelled) return;

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || 'Failed to fetch employee details.',
          );
        }

        setEmployeeDetails(result.data || null);
      } catch (error) {
        if (cancelled) return;
        console.error('DYNAMIC EMPLOYEE FETCH ERROR:', error);
        setEmployeeDetailsError(
          error?.message || 'Failed to fetch employee details.',
        );
      } finally {
        if (!cancelled) {
          setLoadingEmployeeDetails(false);
        }
      }
    };

    void fetchSelectedEmployeeDetails();

    return () => {
      cancelled = true;
    };
  }, [open, selectedEmployeeId]);

  const employeeOptions = useMemo(
    () =>
      employees.map((emp) => {
        const label = emp.empcode && emp.empcode !== '-'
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

  const entryTypeOptions = useMemo(() => {
    const activeTypes = entryTypes.filter(
      (et) =>
        et.status !== false ||
        (entry?.entryTypeId && String(et.id) === String(entry.entryTypeId)),
    );

    return activeTypes.map((et) => {
      const suffix = et.effectOnSalary ? ` (${et.effectOnSalary})` : '';
      const label = `${et.name}${suffix}`;
      return {
        value: String(et.id),
        label,
        title: label,
      };
    });
  }, [entryTypes, entry?.entryTypeId]);

  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = await apiFetch('/api/hr/employee-attendance-entry', {
        method: entry ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          entry ? { id: entry.id, ...payload } : payload,
        ),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(
          result?.message || 'Unable to save Employee Attendance Entry.',
        );
      }

      return result;
    },

    onSuccess: async (result) => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>
              {result?.message ||
                (entry
                  ? 'Employee Attendance Entry updated successfully'
                  : 'Employee Attendance Entry added successfully')}
            </AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );

      queryClient.invalidateQueries({
        queryKey: ['hr-employee-attendance-entries'],
      });

      form.reset(getEmptyValues());

      if (onSuccess) {
        await onSuccess(result?.data || result);
      }

      closeDialog();
    },

    onError: (error) => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>{error.message}</AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );
    },
  });

  const isProcessing = mutation.status === 'pending';

  const handleSubmit = (values) => {
    let hasError = false;

    if (!values.employeeId) {
      form.setError('employeeId', {
        type: 'manual',
        message: 'Employee Name is required.',
      });
      hasError = true;
    }

    if (!values.entryTypeId) {
      form.setError('entryTypeId', {
        type: 'manual',
        message: 'Entry Type is required.',
      });
      hasError = true;
    }

    if (!values.entryDate) {
      form.setError('entryDate', {
        type: 'manual',
        message: 'Date is required.',
      });
      hasError = true;
    }

    if (values.comment && values.comment.trim().length > 1000) {
      form.setError('comment', {
        type: 'manual',
        message: 'Comment must not exceed 1000 characters.',
      });
      hasError = true;
    }

    if (values.status !== 'Approved' && values.status !== 'Unapproved') {
      form.setError('status', {
        type: 'manual',
        message: 'Status is required.',
      });
      hasError = true;
    }

    if (hasError) return;

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields,
    );

    if (missingCustomFields.length > 0) {
      toast.error(
        `Please fill in required custom fields: ${missingCustomFields.join(', ')}`,
      );
      return;
    }

    mutation.mutate({
      employeeId: values.employeeId,
      entryTypeId: values.entryTypeId,
      entryDate: values.entryDate,
      entryTime: values.entryTime ? values.entryTime.trim() : null,
      comment: values.comment?.trim() || null,
      status: values.status || 'Approved',
      customFields: customFields ?? {},
    });
  };

  const handleClose = () => {
    if (isProcessing) return;
    form.reset(getEmptyValues());
    closeDialog();
  };

  const customFieldsChanged =
    JSON.stringify(customFields) !==
    JSON.stringify(entry?.customFields || {});

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex h-[90vh] max-h-[90vh] w-[calc(100%-2rem)] max-w-[600px] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="shrink-0 pb-5">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                {entry ? 'Edit Attendance Entry' : 'Add Attendance Entry'}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  disabled={loadingDropdowns || refreshingDropdowns}
                  onClick={() => void loadDropdowns(true)}
                  title="Refresh Employee & Entry Type options"
                >
                  <RiRefreshLine
                    className={`size-4 ${refreshingDropdowns ? 'animate-spin' : ''}`}
                  />
                </Button>
              </DialogTitle>
              <DialogDescription>
                {entry
                  ? 'Update employee attendance entry information.'
                  : 'Create a new employee attendance entry.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
              <DialogBody className="space-y-5 pb-5">
                {/* 1. EMPLOYEE NAME */}
                <FormField
                  control={form.control}
                  name="employeeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Employee Name <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <SelectSearch
                          options={employeeOptions}
                          value={field.value}
                          onValueChange={(value) => {
                            field.onChange(value);
                            form.clearErrors('employeeId');
                          }}
                          placeholder={
                            loadingDropdowns
                              ? 'Loading employees...'
                              : 'Select Employee'
                          }
                          searchPlaceholder="Search employee by name or code..."
                          emptyMessage="No employees found."
                          disabled={isProcessing || loadingDropdowns}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 2. DYNAMIC FETCH ON SELECTION EMPLOYEE NAME */}
                {selectedEmployeeId && (
                  <div className="rounded-lg border bg-muted/30 p-3.5">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Employee Details (Auto-Fetched)
                      </span>
                      {employeeDetails?.status && (
                        <Badge
                          size="sm"
                          appearance="light"
                          variant={
                            String(employeeDetails.status).toUpperCase() === 'ACTIVE'
                              ? 'success'
                              : 'secondary'
                          }
                        >
                          {employeeDetails.status}
                        </Badge>
                      )}
                    </div>

                    {loadingEmployeeDetails ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                      </div>
                    ) : employeeDetailsError ? (
                      <p className="text-xs text-destructive">
                        {employeeDetailsError}
                      </p>
                    ) : employeeDetails ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <DetailItem
                          label="Employee Code"
                          value={employeeDetails.empcode}
                        />
                        <DetailItem
                          label="Department"
                          value={employeeDetails.department}
                        />
                        <DetailItem
                          label="Designation"
                          value={employeeDetails.designation}
                        />
                        <DetailItem
                          label="Shift"
                          value={employeeDetails.shift}
                        />
                        <DetailItem
                          label="Break Time"
                          value={employeeDetails.breakTime}
                        />
                        <DetailItem
                          label="Job Location"
                          value={employeeDetails.jobLocation}
                        />
                        <DetailItem
                          label="Mobile"
                          value={employeeDetails.mobile}
                        />
                        <div className="col-span-2 sm:col-span-2">
                          <DetailItem
                            label="Email"
                            value={employeeDetails.emailId}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* 3. ENTRY TYPE */}
                <FormField
                  control={form.control}
                  name="entryTypeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Entry Type <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <SelectSearch
                          options={entryTypeOptions}
                          value={field.value}
                          onValueChange={(value) => {
                            field.onChange(value);
                            form.clearErrors('entryTypeId');
                          }}
                          placeholder={
                            loadingDropdowns
                              ? 'Loading entry types...'
                              : 'Select Entry Type'
                          }
                          searchPlaceholder="Search entry type..."
                          emptyMessage="No entry types found."
                          disabled={isProcessing || loadingDropdowns}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 4. DATE (REQUIRED) & 5. TIME (OPTIONAL) */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="entryDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Date <span className="text-destructive">*</span>
                        </FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isProcessing}
                                className="w-full justify-start text-left font-normal"
                              >
                                <CalendarDays className="mr-2 size-4 text-muted-foreground" />
                                <span className="truncate">
                                  {field.value
                                    ? format(
                                        new Date(`${field.value.slice(0, 10)}T00:00:00`),
                                        'dd MMM yyyy',
                                      )
                                    : 'Select date'}
                                </span>
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={
                                field.value
                                  ? new Date(`${field.value.slice(0, 10)}T00:00:00`)
                                  : undefined
                              }
                              onSelect={(date) => {
                                field.onChange(
                                  date ? format(date, 'yyyy-MM-dd') : '',
                                );
                                form.clearErrors('entryDate');
                              }}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="entryTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Time (Optional)</FormLabel>
                        <div className="relative">
                          <FormControl>
                            <Input
                              type="time"
                              {...field}
                              disabled={isProcessing}
                              className={field.value ? 'pr-8' : ''}
                            />
                          </FormControl>
                          {field.value && !isProcessing && (
                            <button
                              type="button"
                              aria-label="Clear time"
                              onClick={() =>
                                form.setValue('entryTime', '', {
                                  shouldDirty: true,
                                })
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* 6. COMMENT */}
                <FormField
                  control={form.control}
                  name="comment"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Comment</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={3}
                          placeholder="Enter comment..."
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 7. STATUS (Approved / Unapproved, Default Approved) */}
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Status <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value || 'Approved'}
                        onValueChange={field.onChange}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="Approved">Approved</SelectItem>
                          <SelectItem value="Unapproved">Unapproved</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 8. CUSTOM FIELDS */}
                <div className="space-y-4 border-t pt-5">
                  <div>
                    <h3 className="text-base font-semibold">Custom Fields</h3>
                    <p className="text-sm text-muted-foreground">
                      Additional employee attendance entry information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="employee-attendance-entry"
                    moduleField="human_resource"
                    values={customFields}
                    onChange={setCustomFields}
                    onFieldsLoaded={(loadedFields) => {
                      setCustomFieldDefinitions(loadedFields);
                    }}
                  />
                </div>
              </DialogBody>
            </ScrollArea>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isProcessing}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={
                  (entry
                    ? !form.formState.isDirty && !customFieldsChanged
                    : false) || isProcessing
                }
              >
                {isProcessing && <LoaderCircleIcon className="animate-spin" />}
                {entry ? 'Update Entry' : 'Add Entry'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default EmployeeAttendanceEntryEditDialog;
