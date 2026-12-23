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
  effectOnTotalSalary: '+',
  status: 'true',
  isDefault: 'false',
};

const toFormValues = (payHeadType) => {
  if (!payHeadType) return EMPTY_VALUES;

  return {
    name: payHeadType.name || '',
    description: payHeadType.description || '',
    effectOnTotalSalary: payHeadType.effectOnTotalSalary || '+',
    status:
      typeof payHeadType.status === 'boolean'
        ? String(payHeadType.status)
        : 'true',
    isDefault:
      typeof payHeadType.isDefault === 'boolean'
        ? String(payHeadType.isDefault)
        : 'false',
  };
};

const PayHeadTypeEditDialog = ({
  open,
  closeDialog,
  payHeadType,
  onSuccess,
}) => {
  const queryClient = useQueryClient();

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    mode: 'onSubmit',
  });

  useEffect(() => {
    if (!open) return;
    form.reset(toFormValues(payHeadType));
    setCustomFields(payHeadType?.customFields ?? {});
    setCustomFieldDefinitions([]);
  }, [open, payHeadType, form]);

  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = await apiFetch('/api/hr/payhead-types', {
        method: payHeadType ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          payHeadType ? { id: payHeadType.id, ...payload } : payload,
        ),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(result?.message || 'Unable to save PayHead Type.');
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
                (payHeadType
                  ? 'PayHead Type updated successfully'
                  : 'PayHead Type added successfully')}
            </AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );

      queryClient.invalidateQueries({ queryKey: ['hr-payhead-types'] });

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
        message: 'PayHead Type is required.',
      });
      hasError = true;
    } else if (name.length > 255) {
      form.setError('name', {
        type: 'manual',
        message: 'PayHead Type must not exceed 255 characters.',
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

    if (!['+', '-', 'neutral'].includes(values.effectOnTotalSalary)) {
      form.setError('effectOnTotalSalary', {
        type: 'manual',
        message: 'Effect On Total Salary selection is required.',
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

    if (values.isDefault !== 'true' && values.isDefault !== 'false') {
      form.setError('isDefault', {
        type: 'manual',
        message: 'Default selection is required.',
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
      effectOnTotalSalary: values.effectOnTotalSalary,
      status: values.status === 'true',
      isDefault: values.isDefault === 'true',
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
    JSON.stringify(payHeadType?.customFields || {});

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
            {payHeadType ? 'Edit PayHead Type' : 'Add PayHead Type'}
          </DialogTitle>
          <DialogDescription>
            {payHeadType
              ? 'Update PayHead Type information.'
              : 'Create a new PayHead Type.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
              <DialogBody className="space-y-6 pb-5">
                {/* 1. PAYHEAD TYPE */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        PayHead Type <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter PayHead Type"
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

                {/* 3. EFFECT ON TOTAL SALARY */}
                <FormField
                  control={form.control}
                  name="effectOnTotalSalary"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Effect On Total Salary{' '}
                        <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select effect" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="+">+ (Addition)</SelectItem>
                          <SelectItem value="-">- (Deduction)</SelectItem>
                          <SelectItem value="neutral">Neutral</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 4. STATUS */}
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

                {/* 5. DEFAULT */}
                <FormField
                  control={form.control}
                  name="isDefault"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Default <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={isProcessing}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select default" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="true">Yes</SelectItem>
                          <SelectItem value="false">No</SelectItem>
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
                      Additional PayHead Type information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="payhead-type"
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
                {payHeadType ? 'Update PayHead Type' : 'Add PayHead Type'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default PayHeadTypeEditDialog;
