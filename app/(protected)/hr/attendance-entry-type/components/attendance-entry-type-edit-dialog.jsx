'use client';

import { useEffect, useState } from 'react';
import { RiCheckboxCircleFill, RiErrorWarningFill } from '@remixicon/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { LoaderCircleIcon } from 'lucide-react';

import { apiFetch } from '@/lib/api';

import { Alert, AlertIcon, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from '../../custom-fields/import-custom-fields';

const EMPTY_VALUES = {
  name: '',
  description: '',
  effectOnSalary: '',
  approved: '',
  unapproved: '',
  status: 'true',
};

const toFormValues = (entryType) => {
  if (!entryType) return EMPTY_VALUES;

  const effect =
    entryType.effectOnSalary === 'Addition' ||
    entryType.effectOnSalary === 'Deduction'
      ? entryType.effectOnSalary
      : '';

  return {
    name: entryType.name || '',
    description: entryType.description || '',
    effectOnSalary: effect,
    approved:
      effect &&
      entryType.approved !== null &&
      entryType.approved !== undefined
        ? String(entryType.approved)
        : '',
    unapproved:
      effect &&
      entryType.unapproved !== null &&
      entryType.unapproved !== undefined
        ? String(entryType.unapproved)
        : '',
    status:
      typeof entryType.status === 'boolean' ? String(entryType.status) : 'true',
  };
};

const AttendanceEntryTypeEditDialog = ({
  open,
  closeDialog,
  entryType,
  onSuccess,
}) => {
  const queryClient = useQueryClient();

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    mode: 'onSubmit',
  });

  const selectedEffect = form.watch('effectOnSalary');
  const requiresApprovalNumbers =
    selectedEffect === 'Addition' || selectedEffect === 'Deduction';

  useEffect(() => {
    if (!open) return;
    form.reset(toFormValues(entryType));
    setCustomFields(entryType?.customFields ?? {});
    setCustomFieldDefinitions([]);
  }, [open, entryType, form]);

  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = await apiFetch('/api/hr/attendance-entry-types', {
        method: entryType ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          entryType ? { id: entryType.id, ...payload } : payload,
        ),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(
          result?.message || 'Unable to save Attendance Entry Type.',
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
                (entryType
                  ? 'Attendance Entry Type updated successfully'
                  : 'Attendance Entry Type added successfully')}
            </AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );

      queryClient.invalidateQueries({
        queryKey: ['hr-attendance-entry-types'],
      });

      form.reset(EMPTY_VALUES);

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
    const name = values.name?.trim();
    const description = values.description?.trim() || null;
    const effectOnSalary =
      values.effectOnSalary === 'Addition' ||
      values.effectOnSalary === 'Deduction'
        ? values.effectOnSalary
        : null;

    if (!name) {
      form.setError('name', {
        type: 'manual',
        message: 'Entry Type is required.',
      });
      hasError = true;
    } else if (name.length > 255) {
      form.setError('name', {
        type: 'manual',
        message: 'Entry Type must not exceed 255 characters.',
      });
      hasError = true;
    }

    if (description && description.length > 1000) {
      form.setError('description', {
        type: 'manual',
        message: 'Description must not exceed 1000 characters.',
      });
      hasError = true;
    }

    let approvedNumber = null;
    let unapprovedNumber = null;

    if (effectOnSalary) {
      const rawApproved = String(values.approved ?? '').trim();
      const rawUnapproved = String(values.unapproved ?? '').trim();

      if (!rawApproved) {
        form.setError('approved', {
          type: 'manual',
          message: 'Approved number is required.',
        });
        hasError = true;
      } else {
        const parsedApproved = Number(rawApproved);
        if (!Number.isFinite(parsedApproved) || parsedApproved < 0) {
          form.setError('approved', {
            type: 'manual',
            message: 'Enter a valid non-negative number.',
          });
          hasError = true;
        } else {
          approvedNumber = parsedApproved;
        }
      }

      if (!rawUnapproved) {
        form.setError('unapproved', {
          type: 'manual',
          message: 'Unapproved number is required.',
        });
        hasError = true;
      } else {
        const parsedUnapproved = Number(rawUnapproved);
        if (!Number.isFinite(parsedUnapproved) || parsedUnapproved < 0) {
          form.setError('unapproved', {
            type: 'manual',
            message: 'Enter a valid non-negative number.',
          });
          hasError = true;
        } else {
          unapprovedNumber = parsedUnapproved;
        }
      }
    }

    if (values.status !== 'true' && values.status !== 'false') {
      form.setError('status', {
        type: 'manual',
        message: 'Status selection is required.',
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
      name,
      description,
      effectOnSalary,
      approved: effectOnSalary ? approvedNumber : null,
      unapproved: effectOnSalary ? unapprovedNumber : null,
      status: values.status === 'true',
      customFields: customFields ?? {},
    });
  };

  const handleClose = () => {
    if (isProcessing) return;
    form.reset(EMPTY_VALUES);
    closeDialog();
  };

  const customFieldsChanged =
    JSON.stringify(customFields) !==
    JSON.stringify(entryType?.customFields || {});

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex h-[90vh] max-h-[90vh] w-[calc(100%-2rem)] max-w-[486px] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="shrink-0 pb-5">
          <DialogTitle>
            {entryType ? 'Edit Entry Type' : 'Add Entry Type'}
          </DialogTitle>
          <DialogDescription>
            {entryType
              ? 'Update attendance entry type information.'
              : 'Create a new attendance entry type.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
              <DialogBody className="space-y-6 pb-5">
                {/* 1. ENTRY TYPE */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Entry Type <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter Entry Type"
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 2. DESCRIPTION */}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={3}
                          placeholder="Enter description"
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 3. EFFECT ON SALARY */}
                <FormField
                  control={form.control}
                  name="effectOnSalary"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Effect On Salary</FormLabel>
                      <Select
                        value={field.value || 'none'}
                        onValueChange={(value) => {
                          const next = value === 'none' ? '' : value;
                          field.onChange(next);
                          if (!next) {
                            form.setValue('approved', '', {
                              shouldDirty: true,
                            });
                            form.setValue('unapproved', '', {
                              shouldDirty: true,
                            });
                            form.clearErrors(['approved', 'unapproved']);
                          }
                        }}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select Effect On Salary" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">
                            Select Effect On Salary
                          </SelectItem>
                          <SelectItem value="Addition">Addition</SelectItem>
                          <SelectItem value="Deduction">Deduction</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 4. APPROVED & UNAPPROVED (shown when Addition or Deduction selected) */}
                {requiresApprovalNumbers && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="approved"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            Approved <span className="text-destructive">*</span>
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="Enter approved"
                              {...field}
                              disabled={isProcessing}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="unapproved"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            Unapproved{' '}
                            <span className="text-destructive">*</span>
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="Enter unapproved"
                              {...field}
                              disabled={isProcessing}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {/* 5. STATUS */}
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Status <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="true">Active</SelectItem>
                          <SelectItem value="false">Inactive</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 6. CUSTOM FIELDS */}
                <div className="space-y-4 border-t pt-5">
                  <div>
                    <h3 className="text-base font-semibold">Custom Fields</h3>
                    <p className="text-sm text-muted-foreground">
                      Additional attendance entry type information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="attendance-entry-type"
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
                  (!form.formState.isDirty && !customFieldsChanged) ||
                  isProcessing
                }
              >
                {isProcessing && <LoaderCircleIcon className="animate-spin" />}
                {entryType ? 'Update Entry Type' : 'Add Entry Type'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default AttendanceEntryTypeEditDialog;
