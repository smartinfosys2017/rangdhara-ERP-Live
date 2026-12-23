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
import { Checkbox } from '@/components/ui/checkbox';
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
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import { SelectSearch } from '@/components/ui/select-search';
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

// Staff role users (for Assign Users multi-select, ordered asc by name)
const ASSIGN_USERS_ENDPOINT = '/api/hr/departments/staff-users';

// Departments list (for Parent Department tree dropdown)
const DEPARTMENTS_ENDPOINT = '/api/hr/departments?page=1&limit=10000&sort=name&dir=asc';

// Countries list for phone country codes (same as Company Info Setup)
const COUNTRIES_ENDPOINT = '/api/countries?page=1&limit=100&sort=name&dir=asc';
const DEFAULT_COUNTRY_CODE = '+91';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;

const getApiList = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  if (Array.isArray(result?.results)) return result.results;

  return [];
};

const splitPhoneNumber = (rawValue) => {
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!raw) {
    return { countryCode: DEFAULT_COUNTRY_CODE, number: '' };
  }

  if (raw.startsWith('+')) {
    const spaceMatch = raw.match(/^(\+\d{1,5})\s+(.+)$/);
    if (spaceMatch) {
      return {
        countryCode: spaceMatch[1],
        number: spaceMatch[2].replace(/\D/g, ''),
      };
    }

    const digits = raw.slice(1).replace(/\D/g, '');
    if (digits.length > 10) {
      const codeLen = digits.length - 10;
      return {
        countryCode: `+${digits.slice(0, codeLen)}`,
        number: digits.slice(codeLen),
      };
    }

    return {
      countryCode: DEFAULT_COUNTRY_CODE,
      number: digits,
    };
  }

  return {
    countryCode: DEFAULT_COUNTRY_CODE,
    number: raw.replace(/\D/g, ''),
  };
};

const formatPhoneValue = (countryCode, number) => {
  const cleanNumber = String(number || '').replace(/\D/g, '');
  if (!cleanNumber) return '';

  const cleanCode = String(countryCode || '').trim();
  return cleanCode ? `${cleanCode} ${cleanNumber}` : cleanNumber;
};

// Department hierarchy helpers (ref: /inventory/item_group)
const buildDepartmentTree = (departments, parentId = null) =>
  departments
    .filter((dept) => (dept.parentId || null) === parentId)
    .sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      }),
    )
    .map((dept) => ({
      ...dept,
      children: buildDepartmentTree(departments, dept.id),
    }));

const flattenDepartmentTree = (departments, level = 0) =>
  departments.flatMap((dept) => [
    {
      id: dept.id,
      name: dept.name || '-',
      level,
    },
    ...flattenDepartmentTree(dept.children || [], level + 1),
  ]);

const getDescendantIds = (departments, parentId, visited = new Set()) => {
  if (!parentId || visited.has(parentId)) return [];

  visited.add(parentId);

  const children = departments.filter((dept) => dept.parentId === parentId);

  return children.flatMap((child) => [
    child.id,
    ...getDescendantIds(departments, child.id, visited),
  ]);
};

const EMPTY_VALUES = {
  name: '',
  parentId: '',
  description: '',
  departmentEmail: '',
  departmentMobileCountryCode: DEFAULT_COUNTRY_CODE,
  departmentMobile: '',
  departmentWhatsappCountryCode: DEFAULT_COUNTRY_CODE,
  departmentWhatsapp: '',
  whatsappSameAsMobile: false,
  assignedUserIds: [],
  status: 'true',
  isDefault: 'false',
  enableNameInTicketSection: false,
};

const toFormValues = (department) => {
  if (!department) return EMPTY_VALUES;

  const mobile = splitPhoneNumber(department.departmentMobile);
  const whatsapp = splitPhoneNumber(department.departmentWhatsapp);

  return {
    name: department.name || '',
    parentId: department.parentId ? String(department.parentId) : '',
    description: department.description || '',
    departmentEmail: department.departmentEmail || '',
    departmentMobileCountryCode: mobile.countryCode,
    departmentMobile: mobile.number,
    departmentWhatsappCountryCode: whatsapp.countryCode,
    departmentWhatsapp: whatsapp.number,
    whatsappSameAsMobile: false,
    assignedUserIds: Array.isArray(department.assignedUserIds)
      ? department.assignedUserIds.map(String)
      : (department.assignedUsers || []).map((u) => String(u.id ?? u)),
    status:
      typeof department.status === 'boolean'
        ? String(department.status)
        : 'true',
    isDefault: department.isDefault === true ? 'true' : 'false',
    enableNameInTicketSection: Boolean(department.enableNameInTicketSection),
  };
};

const DepartmentEditDialog = ({ open, closeDialog, department, onSuccess }) => {
  const queryClient = useQueryClient();
  const isEditMode = Boolean(department);

  // Custom fields
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // Countries (for phone codes)
  const [countries, setCountries] = useState([]);
  const [countriesLoading, setCountriesLoading] = useState(false);

  // Parent department + Assign users (staff role) options
  const [parentDepartments, setParentDepartments] = useState([]);
  const [parentDepartmentsLoading, setParentDepartmentsLoading] = useState(false);
  const [assignUserOptions, setAssignUserOptions] = useState([]);
  const [assignUsersLoading, setAssignUsersLoading] = useState(false);

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    mode: 'onSubmit',
  });

  const whatsappSameAsMobile = form.watch('whatsappSameAsMobile');
  const mobileCountryCode = form.watch('departmentMobileCountryCode');
  const mobileNumber = form.watch('departmentMobile');

  // Populate form when the selected department changes
  useEffect(() => {
    form.reset(toFormValues(department));
    setCustomFields(department?.customFields ?? {});
    setCustomFieldDefinitions([]);
  }, [department, form]);

  // Keep WhatsApp synced with Mobile when "Same as Mobile" is checked
  useEffect(() => {
    if (!whatsappSameAsMobile) return;

    if (form.getValues('departmentWhatsappCountryCode') !== mobileCountryCode) {
      form.setValue('departmentWhatsappCountryCode', mobileCountryCode, {
        shouldDirty: true,
      });
    }

    if (form.getValues('departmentWhatsapp') !== mobileNumber) {
      form.setValue('departmentWhatsapp', mobileNumber, {
        shouldDirty: true,
      });
    }
  }, [whatsappSameAsMobile, mobileCountryCode, mobileNumber, form]);

  // Load countries for phone codes while dialog is open
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadCountries = async () => {
      try {
        setCountriesLoading(true);
        const response = await apiFetch(COUNTRIES_ENDPOINT);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load countries');
        }

        if (!cancelled) {
          setCountries(getApiList(result));
        }
      } catch (error) {
        console.error('DEPARTMENT COUNTRIES LOAD ERROR:', error);
        if (!cancelled) {
          setCountries([]);
        }
      } finally {
        if (!cancelled) setCountriesLoading(false);
      }
    };

    void loadCountries();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Load parent departments while dialog is open (ref: /inventory/item_group)
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadParentDepartments = async () => {
      try {
        setParentDepartmentsLoading(true);
        const response = await apiFetch(DEPARTMENTS_ENDPOINT);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load departments');
        }

        if (!cancelled) {
          const allDepartments = getApiList(result);
          const excludedIds = new Set(
            department?.id
              ? [
                  String(department.id),
                  ...getDescendantIds(allDepartments, department.id).map(String),
                ]
              : [],
          );
          const eligible = allDepartments.filter(
            (item) => !excludedIds.has(String(item.id)),
          );
          const tree = buildDepartmentTree(eligible);
          setParentDepartments(flattenDepartmentTree(tree));
        }
      } catch (error) {
        console.error('PARENT DEPARTMENTS LOAD ERROR:', error);
        if (!cancelled) {
          setParentDepartments([]);
        }
      } finally {
        if (!cancelled) setParentDepartmentsLoading(false);
      }
    };

    void loadParentDepartments();

    return () => {
      cancelled = true;
    };
  }, [open, department?.id]);

  // Load staff role users ordered asc by name (for Assign Users multi-select)
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadAssignUsers = async () => {
      try {
        setAssignUsersLoading(true);
        const response = await apiFetch(ASSIGN_USERS_ENDPOINT);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load staff users');
        }

        const users = getApiList(result);

        if (!cancelled) {
          setAssignUserOptions(
            users
              .map((user) => ({
                value: String(user.id),
                label:
                  user.displayName ||
                  user.name ||
                  [user.firstName, user.lastName].filter(Boolean).join(' ') ||
                  user.email ||
                  String(user.id),
              }))
              .sort((a, b) =>
                a.label.localeCompare(b.label, undefined, {
                  sensitivity: 'base',
                }),
              ),
          );
        }
      } catch (error) {
        console.error('DEPARTMENT ASSIGN USERS LOAD ERROR:', error);
        if (!cancelled) {
          setAssignUserOptions([]);
          toast.error(error.message || 'Failed to load staff users.');
        }
      } finally {
        if (!cancelled) setAssignUsersLoading(false);
      }
    };

    void loadAssignUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Mutation
  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = await apiFetch('/api/hr/departments', {
        method: department ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(department ? { id: department.id, ...payload } : payload),
      });

      let result = {};

      try {
        result = await response.json();
      } catch {
        result = {};
      }

      if (!response.ok || !result.success) {
        throw new Error(result?.message || 'Unable to save department.');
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
                (department
                  ? 'Department updated successfully'
                  : 'Department added successfully')}
            </AlertTitle>
          </Alert>
        ),
        { position: 'top-center' },
      );

      queryClient.invalidateQueries({ queryKey: ['support-departments'] });

      form.reset(EMPTY_VALUES);
      setCustomFields({});

      if (onSuccess) {
        await onSuccess(result?.data || result?.department || result);
      }

      // Keep the Add modal open after saving so users can add multiple records quickly.
      if (isEditMode) {
        closeDialog();
      }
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

  // Submit
  const handleSubmit = (values) => {
    let hasError = false;

    const name = values.name?.trim();
    const email = values.departmentEmail?.trim();
    const selectedMobileCode = values.departmentMobileCountryCode?.trim() || '';
    const mobileDigits = values.departmentMobile?.replace(/\D/g, '') || '';
    const formattedMobile = formatPhoneValue(selectedMobileCode, mobileDigits);

    const selectedWhatsappCode = values.whatsappSameAsMobile
      ? selectedMobileCode
      : values.departmentWhatsappCountryCode?.trim() || '';
    const whatsappDigits = values.whatsappSameAsMobile
      ? mobileDigits
      : values.departmentWhatsapp?.replace(/\D/g, '') || '';
    const formattedWhatsapp = formatPhoneValue(selectedWhatsappCode, whatsappDigits);

    if (!name) {
      form.setError('name', { type: 'manual', message: 'Department name is required.' });
      hasError = true;
    } else if (name.length > 255) {
      form.setError('name', {
        type: 'manual',
        message: 'Department name must not exceed 255 characters.',
      });
      hasError = true;
    }

    if (email && !EMAIL_REGEX.test(email)) {
      form.setError('departmentEmail', { type: 'manual', message: 'Enter a valid email address.' });
      hasError = true;
    }

    if (mobileDigits && !selectedMobileCode) {
      form.setError('departmentMobile', {
        type: 'manual',
        message: 'Select a country code for department mobile.',
      });
      hasError = true;
    } else if (formattedMobile && !PHONE_REGEX.test(formattedMobile)) {
      form.setError('departmentMobile', { type: 'manual', message: 'Enter a valid mobile number.' });
      hasError = true;
    }

    if (whatsappDigits && !selectedWhatsappCode) {
      form.setError('departmentWhatsapp', {
        type: 'manual',
        message: 'Select a country code for WhatsApp number.',
      });
      hasError = true;
    } else if (formattedWhatsapp && !PHONE_REGEX.test(formattedWhatsapp)) {
      form.setError('departmentWhatsapp', {
        type: 'manual',
        message: 'Enter a valid WhatsApp number.',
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
      parentId: values.parentId || null,
      description: values.description?.trim() || null,
      departmentEmail: email || null,
      departmentMobile: formattedMobile || null,
      departmentWhatsapp: formattedWhatsapp || null,
      assignedUserIds: Array.isArray(values.assignedUserIds)
        ? values.assignedUserIds.map(String)
        : [],
      status: values.status === 'true',
      isDefault: values.isDefault === 'true',
      enableNameInTicketSection: Boolean(values.enableNameInTicketSection),
      customFields: customFields ?? {},
    });
  };

  // Close
  const handleClose = () => {
    if (isProcessing) return;
    form.reset(EMPTY_VALUES);
    closeDialog();
  };

  const customFieldsChanged =
    JSON.stringify(customFields) !== JSON.stringify(department?.customFields || {});

  const countryCodeOptions = countries
    .filter((country) => country.phoneCode)
    .map((country) => ({
      label: `${country.phoneCode} (${country.name})`,
      value: String(country.phoneCode),
    }))
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
    );

  const resolvedCountryCodeOptions = countryCodeOptions.length
    ? countryCodeOptions
    : [{ label: '+91 (India)', value: DEFAULT_COUNTRY_CODE }];

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="pb-5">
          <DialogTitle>{department ? 'Edit Department' : 'Add Department'}</DialogTitle>
          <DialogDescription>
            {department ? 'Update department information.' : 'Create a new department.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col">
            <DialogBody className="space-y-6 pb-5">
              <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
                {/* 1. DEPARTMENT NAME */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Department Name <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter department name"
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 2. PARENT DEPARTMENT (ref: /inventory/item_group) */}
                <FormField
                  control={form.control}
                  name="parentId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Parent Department</FormLabel>
                      <SelectSearch
                        options={[
                          {
                            value: '',
                            label: 'Root (No Parent)',
                          },
                          ...parentDepartments.map((dept) => ({
                            value: String(dept.id),
                            label: `${'— '.repeat(dept.level || 0)}${dept.name}`,
                          })),
                        ]}
                        value={field.value ? String(field.value) : ''}
                        onValueChange={(value) => field.onChange(value || '')}
                        placeholder={
                          parentDepartmentsLoading
                            ? 'Loading departments...'
                            : 'Root (No Parent)'
                        }
                        searchPlaceholder="Search department..."
                        emptyMessage={
                          parentDepartmentsLoading
                            ? 'Loading departments...'
                            : 'No departments found.'
                        }
                        disabled={isProcessing || parentDepartmentsLoading}
                        triggerClassName="w-full"
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 3. DEPARTMENT EMAIL */}
                <FormField
                  control={form.control}
                  name="departmentEmail"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Department Email</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="department@company.com"
                          {...field}
                          disabled={isProcessing}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 4. ASSIGN USERS (MULTIPLE, STAFF ROLE USERS ASC BY NAME) */}
                <FormField
                  control={form.control}
                  name="assignedUserIds"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Assign Users</FormLabel>
                      <MultiSelect
                        options={assignUserOptions}
                        value={field.value || []}
                        onValueChange={(next) =>
                          field.onChange(
                            Array.isArray(next) ? next.map(String) : [],
                          )
                        }
                        placeholder={
                          assignUsersLoading
                            ? 'Loading users...'
                            : 'Select users'
                        }
                        searchPlaceholder="Search users..."
                        className="w-full"
                        disabled={isProcessing || assignUsersLoading}
                      />
                      {!assignUsersLoading && !assignUserOptions.length && (
                        <p className="text-xs text-muted-foreground">
                          No staff role users found.
                        </p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 3. DESCRIPTION */}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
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

                {/* 4. DEPARTMENT MOBILE */}
                <FormField
                  control={form.control}
                  name="departmentMobile"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Department Mobile</FormLabel>
                      <div className="flex items-center gap-2">
                        <FormField
                          control={form.control}
                          name="departmentMobileCountryCode"
                          render={({ field: countryCodeField }) => (
                            <SelectSearch
                              className="w-[150px] shrink-0 sm:w-[175px]"
                              value={countryCodeField.value}
                              onValueChange={(value) => {
                                countryCodeField.onChange(value);
                                form.clearErrors('departmentMobile');
                              }}
                              options={resolvedCountryCodeOptions}
                              placeholder={countriesLoading ? 'Loading...' : 'Select Code'}
                              searchPlaceholder="Search country code..."
                              emptyMessage="No country code found."
                              disabled={isProcessing}
                            />
                          )}
                        />
                        <FormControl>
                          <Input
                            type="tel"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            className="min-w-0 flex-1"
                            placeholder="Mobile Number"
                            value={field.value}
                            onChange={(e) =>
                              field.onChange(e.target.value.replace(/\D/g, ''))
                            }
                            disabled={isProcessing}
                          />
                        </FormControl>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 5. DEPARTMENT WHATSAPP */}
                <FormField
                  control={form.control}
                  name="departmentWhatsapp"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Department WhatsApp</FormLabel>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <FormField
                            control={form.control}
                            name="departmentWhatsappCountryCode"
                            render={({ field: countryCodeField }) => (
                              <SelectSearch
                                className="w-[150px] shrink-0 sm:w-[175px]"
                                value={countryCodeField.value}
                                onValueChange={(value) => {
                                  countryCodeField.onChange(value);
                                  if (form.getValues('whatsappSameAsMobile')) {
                                    form.setValue('whatsappSameAsMobile', false, {
                                      shouldDirty: true,
                                    });
                                  }
                                  form.clearErrors('departmentWhatsapp');
                                }}
                                options={resolvedCountryCodeOptions}
                                placeholder={countriesLoading ? 'Loading...' : 'Select Code'}
                                searchPlaceholder="Search country code..."
                                emptyMessage="No country code found."
                                disabled={isProcessing}
                              />
                            )}
                          />
                          <FormControl>
                            <Input
                              type="tel"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className="min-w-0 flex-1"
                              placeholder="WhatsApp Number"
                              value={field.value}
                              onChange={(e) => {
                                field.onChange(e.target.value.replace(/\D/g, ''));
                                if (form.getValues('whatsappSameAsMobile')) {
                                  form.setValue('whatsappSameAsMobile', false, {
                                    shouldDirty: true,
                                  });
                                }
                              }}
                              disabled={isProcessing}
                            />
                          </FormControl>
                        </div>

                        <FormField
                          control={form.control}
                          name="whatsappSameAsMobile"
                          render={({ field: sameField }) => (
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              <Checkbox
                                id="department-whatsapp-same-as-mobile"
                                checked={Boolean(sameField.value)}
                                onCheckedChange={(checked) => {
                                  const isSame = Boolean(checked);
                                  sameField.onChange(isSame);

                                  if (isSame) {
                                    form.setValue(
                                      'departmentWhatsappCountryCode',
                                      form.getValues('departmentMobileCountryCode'),
                                      { shouldDirty: true },
                                    );
                                    form.setValue(
                                      'departmentWhatsapp',
                                      form.getValues('departmentMobile'),
                                      { shouldDirty: true },
                                    );
                                    form.clearErrors('departmentWhatsapp');
                                  }
                                }}
                                disabled={isProcessing}
                              />
                              <Label
                                htmlFor="department-whatsapp-same-as-mobile"
                                className="cursor-pointer text-sm"
                              >
                                Same as Mobile
                              </Label>
                            </div>
                          )}
                        />
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* STATUS */}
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

                {/* 9. DEFAULT */}
                <FormField
                  control={form.control}
                  name="isDefault"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Default <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={field.value || 'false'}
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
              </div>

              {/* 10. TICKET SETTINGS (static for now) */}
              <div className="space-y-4 border-t pt-5">
                <div>
                  <h3 className="text-base font-semibold">Ticket Settings</h3>
                  <p className="text-sm text-muted-foreground">
                    Ticket-related options for this department.
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="enableNameInTicketSection"
                  render={({ field }) => (
                    <FormItem>
                      <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30">
                        <Checkbox
                          className="mt-0.5"
                          checked={Boolean(field.value)}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                          disabled={isProcessing}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">
                            Show department name in ticket section
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Enable this to display the department name on tickets.
                          </span>
                        </span>
                      </label>
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Ticket Management Managers</Label>
                    <Input disabled placeholder="Coming soon" />
                  </div>

                  <div className="space-y-2">
                    <Label>Map Ticket Types</Label>
                    <Input disabled placeholder="Coming soon" />
                  </div>
                </div>
              </div>

              {/* CUSTOM FIELDS */}
              <div className="space-y-4 border-t pt-5">
                <div>
                  <h3 className="text-base font-semibold">Custom Fields</h3>
                  <p className="text-sm text-muted-foreground">
                    Additional department information.
                  </p>
                </div>

                <DepartmentCustomFields
                  moduleKey="department"
                  moduleField="human_resource"
                  values={customFields}
                  onChange={setCustomFields}
                  onFieldsLoaded={(loadedFields) => {
                    setCustomFieldDefinitions(loadedFields);
                  }}
                />
              </div>
            </DialogBody>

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
                disabled={(!form.formState.isDirty && !customFieldsChanged) || isProcessing}
              >
                {isProcessing && <LoaderCircleIcon className="animate-spin" />}
                {department ? 'Update Department' : 'Add Department'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default DepartmentEditDialog;