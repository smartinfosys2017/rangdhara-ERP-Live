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

// NOTE: change this to your roles list endpoint (must return id + name).
const ROLE_ENDPOINT = '/api/user-management/roles?limit=1000';

// Staff list for a role (loaded every time the role changes)
const STAFF_BY_ROLE_ENDPOINT = '/api/user-management/users';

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

// Staff -> role id (only used as an edit-mode fallback when the department has no linked role).
const getStaffRoleId = (person) =>
  String(
    person?.roleId ??
      person?.user?.roleId ??
      person?.user?.role?.id ??
      person?.role?.id ??
      '',
  );

const EMPTY_VALUES = {
  name: '',
  description: '',
  departmentEmail: '',
  departmentMobileCountryCode: DEFAULT_COUNTRY_CODE,
  departmentMobile: '',
  departmentWhatsappCountryCode: DEFAULT_COUNTRY_CODE,
  departmentWhatsapp: '',
  whatsappSameAsMobile: false,
  roleId: '',
  staffIds: [],
  status: 'true',
  isDefault: '',
  enableNameInTicketSection: false,
};

const toFormValues = (department) => {
  if (!department) return EMPTY_VALUES;

  const mobile = splitPhoneNumber(department.departmentMobile);
  const whatsapp = splitPhoneNumber(department.departmentWhatsapp);

  return {
    name: department.name || '',
    description: department.description || '',
    departmentEmail: department.departmentEmail || '',
    departmentMobileCountryCode: mobile.countryCode,
    departmentMobile: mobile.number,
    departmentWhatsappCountryCode: whatsapp.countryCode,
    departmentWhatsapp: whatsapp.number,
    whatsappSameAsMobile: false,
    // Single role: first linked role of the department
    roleId: String(
      department.roles?.[0]?.id ??
        department.roleId ??
        getStaffRoleId(department.staff?.[0]),
    ),
    staffIds: (department.staff || []).map((s) => String(s.id ?? s)),
    status:
      typeof department.status === 'boolean'
        ? String(department.status)
        : 'true',
    isDefault:
      typeof department.isDefault === 'boolean'
        ? String(department.isDefault)
        : '',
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

  // Role + staff options
  const [roleOptions, setRoleOptions] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [staffOptions, setStaffOptions] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);

  const form = useForm({
    defaultValues: EMPTY_VALUES,
    mode: 'onSubmit',
  });

  const selectedRoleId = form.watch('roleId');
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

  // Load roles only while dialog is open in edit mode
  useEffect(() => {
    if (!open || !isEditMode) return;

    let cancelled = false;

    const loadRoles = async () => {
      try {
        setRolesLoading(true);
        const response = await apiFetch(ROLE_ENDPOINT);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load roles');
        }

        const roles = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : [];

        if (!cancelled) {
          setRoleOptions(
            roles.map((role) => ({
              value: String(role.id),
              label: role.name || String(role.id),
            })),
          );
        }
      } catch (error) {
        console.error('DEPARTMENT ROLE LOAD ERROR:', error);
        if (!cancelled) {
          setRoleOptions([]);
          toast.error(error.message || 'Failed to load roles.');
        }
      } finally {
        if (!cancelled) setRolesLoading(false);
      }
    };

    void loadRoles();

    return () => {
      cancelled = true;
    };
  }, [open, isEditMode]);

  // Every time the role changes, load the staff of that role (edit mode only)
  useEffect(() => {
    if (!open || !isEditMode) return;

    if (!selectedRoleId) {
      setStaffOptions([]);
      return;
    }

    let cancelled = false;

    const loadStaffByRole = async () => {
      try {
        setStaffLoading(true);

        const params = new URLSearchParams({
          page: '1',
          limit: '1000',
          sort: 'createdAt',
          dir: 'desc',
          roleId: selectedRoleId,
        });

        const response = await apiFetch(`${STAFF_BY_ROLE_ENDPOINT}?${params.toString()}`);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load staff');
        }

        const users = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.users)
              ? result.data.users
              : [];

        if (!cancelled) {
          setStaffOptions(
            users.map((person) => ({
              // Department.staff is a StaffUser relation: prefer the staff id if the API returns one
              value: String(person.staffId ?? person.staff?.id ?? person.id),
              label:
                person.name ||
                person.fullName ||
                [person.firstName, person.lastName].filter(Boolean).join(' ') ||
                person.email ||
                'Staff member',
            })),
          );
        }
      } catch (error) {
        console.error('DEPARTMENT STAFF LOAD ERROR:', error);

        if (!cancelled) {
          setStaffOptions([]);
          toast.error(error.message || 'Failed to load staff.');
        }
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    };

    void loadStaffByRole();

    return () => {
      cancelled = true;
    };
  }, [open, selectedRoleId]);

  const visibleStaffOptions = staffOptions;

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

      if (onSuccess) {
        await onSuccess(result?.data || result?.department || result);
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

    if (!email) {
      form.setError('departmentEmail', {
        type: 'manual',
        message: 'Department email is required.',
      });
      hasError = true;
    } else if (!EMAIL_REGEX.test(email)) {
      form.setError('departmentEmail', { type: 'manual', message: 'Enter a valid email address.' });
      hasError = true;
    }

    if (!mobileDigits) {
      form.setError('departmentMobile', {
        type: 'manual',
        message: 'Department mobile is required.',
      });
      hasError = true;
    } else if (!selectedMobileCode) {
      form.setError('departmentMobile', {
        type: 'manual',
        message: 'Select a country code for department mobile.',
      });
      hasError = true;
    } else if (!PHONE_REGEX.test(formattedMobile)) {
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

    if (isEditMode && (values.staffIds || []).length > 0 && !values.roleId) {
      form.setError('roleId', { type: 'manual', message: 'Select a role for the chosen staff.' });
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
      description: values.description?.trim() || null,
      departmentEmail: email || null,
      departmentMobile: formattedMobile || null,
      departmentWhatsapp: formattedWhatsapp || null,
      roleId: isEditMode ? values.roleId || null : null,
      staffIds: isEditMode ? values.staffIds || [] : [],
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
    }));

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
        className="mx-auto flex h-[90vh] max-h-[90vh] w-[calc(100%-2rem)] max-w-[486px] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="shrink-0 pb-5">
          <DialogTitle>{department ? 'Edit Department' : 'Add Department'}</DialogTitle>
          <DialogDescription>
            {department ? 'Update department information.' : 'Create a new department.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ScrollArea className="min-h-0 flex-1 pe-3 -me-3">
              <DialogBody className="space-y-6 pb-5">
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

                {/* 3. DEPARTMENT EMAIL */}
                <FormField
                  control={form.control}
                  name="departmentEmail"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Department Email <span className="text-destructive">*</span>
                      </FormLabel>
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

                {/* 4. DEPARTMENT MOBILE */}
                <FormField
                  control={form.control}
                  name="departmentMobile"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Department Mobile <span className="text-destructive">*</span>
                      </FormLabel>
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

                {isEditMode && (
                  <>
                    {/* 6. SELECT ROLE (SINGLE) */}
                    <FormField
                      control={form.control}
                      name="roleId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Select Role</FormLabel>
                          <SelectSearch
                            options={roleOptions}
                            value={field.value}
                            onValueChange={(value) => {
                              const next = String(value ?? '');
                              if (next === field.value) return;

                              field.onChange(next);
                              // Staff list depends on role, so reset the staff selection
                              form.setValue('staffIds', [], { shouldDirty: true });
                            }}
                            placeholder="Select role"
                            searchPlaceholder="Search roles..."
                            emptyMessage="No roles found."
                            disabled={isProcessing || rolesLoading}
                          />
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* 7. SELECT STAFF (MULTIPLE, BASED ON ROLE) */}
                    <FormField
                      control={form.control}
                      name="staffIds"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Select Staff</FormLabel>
                          <MultiSelect
                            options={visibleStaffOptions}
                            value={field.value || []}
                            onValueChange={(next) =>
                              field.onChange(Array.isArray(next) ? next.map(String) : [])
                            }
                            placeholder={selectedRoleId ? 'Select staff' : 'Select role first'}
                            searchPlaceholder="Search staff..."
                            className="w-full"
                            disabled={isProcessing || staffLoading || !selectedRoleId}
                          />
                          {selectedRoleId && !staffLoading && !visibleStaffOptions.length && (
                            <p className="text-xs text-muted-foreground">
                              No staff found for this role.
                            </p>
                          )}
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}

                {/* 8. STATUS */}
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

                {/* 9. TICKET SETTINGS (static for now) */}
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

                  <div className="space-y-2">
                    <Label>Ticket Management Managers</Label>
                    <Input disabled placeholder="Coming soon" />
                  </div>

                  <div className="space-y-2">
                    <Label>Map Ticket Types</Label>
                    <Input disabled placeholder="Coming soon" />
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