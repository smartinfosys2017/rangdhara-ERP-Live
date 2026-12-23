'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiRefreshLine,
} from '@remixicon/react';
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
import { SelectSearch } from '@/components/ui/select-search';
import { Textarea } from '@/components/ui/textarea';

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from '../../custom-fields/import-custom-fields';

const PAYHEAD_ENTRY_TYPES = [
  'User Defined Value',
  'Flat Rate',
  'On Attendance',
  'On Production',
  'On Formula',
  'On Adjustment',
];

const EMPTY_VALUES = {
  name: '',
  payHeadTypeId: '',
  unitId: '',
  payHeadEntryType: '',
  description: '',
  status: 'true',
};

const toFormValues = (payHead) => {
  if (!payHead) return EMPTY_VALUES;

  return {
    name: payHead.name || '',
    payHeadTypeId: payHead.payHeadTypeId ? String(payHead.payHeadTypeId) : '',
    unitId: payHead.unitId ? String(payHead.unitId) : '',
    payHeadEntryType: payHead.payHeadEntryType || '',
    description: payHead.description || '',
    status:
      typeof payHead.status === 'boolean' ? String(payHead.status) : 'true',
  };
};

const formatUnitOptionLabel = (unit) => {
  const name = unit?.unitName ? String(unit.unitName).trim() : '';
  const abbr = unit?.abbreviation ? String(unit.abbreviation).trim() : '';
  if (name && abbr) return `${name} (${abbr})`;
  return name || abbr || '-';
};

const PayHeadEditDialog = ({ open, closeDialog, payHead, onSuccess }) => {
  const queryClient = useQueryClient();

  const [payHeadTypes, setPayHeadTypes] = useState([]);
  const [units, setUnits] = useState([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);
  const [refreshingDropdowns, setRefreshingDropdowns] = useState(false);

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    mode: 'onSubmit',
  });

  const loadDropdowns = useCallback(
    async (isRefresh = false, applyDefaultSelection = false) => {
      try {
        if (isRefresh) {
          setRefreshingDropdowns(true);
        } else {
          setLoadingDropdowns(true);
        }

        const response = await apiFetch('/api/hr/payheads?type=dropdowns', {
          cache: 'no-store',
        });
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || 'Failed to load dropdown options.',
          );
        }

        const loadedTypes = Array.isArray(result.data?.payHeadTypes)
          ? result.data.payHeadTypes
          : [];
        const loadedUnits = Array.isArray(result.data?.units)
          ? result.data.units
          : [];

        setPayHeadTypes(loadedTypes);
        setUnits(loadedUnits);

        // Pre-select the PayHead Type with Default = Yes when creating a new PayHead.
        if (applyDefaultSelection) {
          const currentValue = form.getValues('payHeadTypeId');
          if (!currentValue) {
            const defaultType =
              loadedTypes.find(
                (type) => type.isDefault && type.status !== false,
              ) || loadedTypes.find((type) => type.isDefault);

            if (defaultType?.id) {
              form.setValue('payHeadTypeId', String(defaultType.id), {
                shouldDirty: false,
                shouldValidate: false,
              });
            }
          }
        }

        if (isRefresh) {
          toast.success('Dropdown options refreshed.');
        }
      } catch (error) {
        console.error('LOAD PAYHEAD DROPDOWNS ERROR:', error);
        toast.error(error?.message || 'Failed to load dropdown options.');
      } finally {
        setLoadingDropdowns(false);
        setRefreshingDropdowns(false);
      }
    },
    [form],
  );

  useEffect(() => {
    if (!open) return;
    form.reset(toFormValues(payHead));
    setCustomFields(payHead?.customFields ?? {});
    setCustomFieldDefinitions([]);
    void loadDropdowns(false, !payHead);
  }, [open, payHead, form, loadDropdowns]);

  const payHeadTypeOptions = useMemo(() => {
    const filtered = payHeadTypes.filter(
      (type) =>
        type.status !== false ||
        (payHead?.payHeadTypeId &&
          String(type.id) === String(payHead.payHeadTypeId)),
    );

    return filtered.map((type) => {
      const effectText = type.effectOnTotalSalary
        ? ` (${type.effectOnTotalSalary === 'neutral' ? 'Neutral' : type.effectOnTotalSalary})`
        : '';
      const defaultTag = type.isDefault ? ' • Default' : '';
      const inactiveTag = type.status === false ? ' [Inactive]' : '';
      const label = `${type.name}${effectText}${defaultTag}${inactiveTag}`;

      return {
        value: String(type.id),
        label,
        title: label,
      };
    });
  }, [payHeadTypes, payHead?.payHeadTypeId]);

  const unitOptions = useMemo(() => {
    const filtered = units.filter(
      (unit) =>
        unit.status !== false ||
        (payHead?.unitId && String(unit.id) === String(payHead.unitId)),
    );

    return filtered.map((unit) => {
      const base = formatUnitOptionLabel(unit);
      const inactiveTag = unit.status === false ? ' [Inactive]' : '';
      const label = `${base}${inactiveTag}`;

      return {
        value: String(unit.id),
        label,
        title: label,
      };
    });
  }, [units, payHead?.unitId]);

  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = await apiFetch('/api/hr/payheads', {
        method: payHead ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payHead ? { id: payHead.id, ...payload } : payload),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(result?.message || 'Unable to save PayHead.');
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
                (payHead
                  ? 'PayHead updated successfully'
                  : 'PayHead added successfully')}
            </AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );

      queryClient.invalidateQueries({ queryKey: ['hr-payheads'] });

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

    if (!name) {
      form.setError('name', {
        type: 'manual',
        message: 'PayHead Name is required.',
      });
      hasError = true;
    } else if (name.length > 255) {
      form.setError('name', {
        type: 'manual',
        message: 'PayHead Name must not exceed 255 characters.',
      });
      hasError = true;
    }

    if (!values.payHeadTypeId) {
      form.setError('payHeadTypeId', {
        type: 'manual',
        message: 'PayHead Type is required.',
      });
      hasError = true;
    }

    if (!values.unitId) {
      form.setError('unitId', {
        type: 'manual',
        message: 'Unit Of Measure is required.',
      });
      hasError = true;
    }

    if (!PAYHEAD_ENTRY_TYPES.includes(values.payHeadEntryType)) {
      form.setError('payHeadEntryType', {
        type: 'manual',
        message: 'PayHead Entry Type is required.',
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
      payHeadTypeId: values.payHeadTypeId,
      unitId: values.unitId,
      payHeadEntryType: values.payHeadEntryType,
      description,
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
    JSON.stringify(payHead?.customFields || {});

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex h-[90vh] max-h-[90vh] w-[calc(100%-2rem)] max-w-[520px] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="shrink-0 pb-5">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                {payHead ? 'Edit PayHead' : 'Add PayHead'}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  disabled={loadingDropdowns || refreshingDropdowns}
                  onClick={() => void loadDropdowns(true, !payHead)}
                  title="Refresh PayHead Type & Unit options"
                >
                  <RiRefreshLine
                    className={`size-4 ${refreshingDropdowns ? 'animate-spin' : ''}`}
                  />
                </Button>
              </DialogTitle>
              <DialogDescription>
                {payHead
                  ? 'Update PayHead information.'
                  : 'Create a new PayHead.'}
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
              <DialogBody className="space-y-6 pb-5">
                {/* 1. PAYHEAD NAME */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        PayHead Name <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter PayHead Name"
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 2. PAYHEAD TYPE */}
                <FormField
                  control={form.control}
                  name="payHeadTypeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        PayHead Type <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <SelectSearch
                          options={payHeadTypeOptions}
                          value={field.value}
                          onValueChange={(value) => {
                            field.onChange(value);
                            form.clearErrors('payHeadTypeId');
                          }}
                          placeholder={
                            loadingDropdowns
                              ? 'Loading PayHead Types...'
                              : 'Select PayHead Type'
                          }
                          searchPlaceholder="Search PayHead Type..."
                          emptyMessage="No PayHead Types found."
                          disabled={isProcessing || loadingDropdowns}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 3. UNIT OF MEASURE */}
                <FormField
                  control={form.control}
                  name="unitId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Unit Of Measure{' '}
                        <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <SelectSearch
                          options={unitOptions}
                          value={field.value}
                          onValueChange={(value) => {
                            field.onChange(value);
                            form.clearErrors('unitId');
                          }}
                          placeholder={
                            loadingDropdowns
                              ? 'Loading Units...'
                              : 'Select Unit Of Measure'
                          }
                          searchPlaceholder="Search Unit Of Measure..."
                          emptyMessage="No units found."
                          disabled={isProcessing || loadingDropdowns}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 4. PAYHEAD ENTRY TYPE */}
                <FormField
                  control={form.control}
                  name="payHeadEntryType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        PayHead Entry Type{' '}
                        <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={(value) => {
                          field.onChange(value);
                          form.clearErrors('payHeadEntryType');
                        }}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select PayHead Entry Type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {PAYHEAD_ENTRY_TYPES.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 5. DESCRIPTION */}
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

                {/* 6. STATUS */}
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

                {/* 7. CUSTOM FIELDS */}
                <div className="space-y-4 border-t pt-5">
                  <div>
                    <h3 className="text-base font-semibold">Custom Fields</h3>
                    <p className="text-sm text-muted-foreground">
                      Additional PayHead information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="payhead"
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
                  (Boolean(payHead) &&
                    !form.formState.isDirty &&
                    !customFieldsChanged) ||
                  isProcessing
                }
              >
                {isProcessing && <LoaderCircleIcon className="animate-spin" />}
                {payHead ? 'Update PayHead' : 'Add PayHead'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default PayHeadEditDialog;
