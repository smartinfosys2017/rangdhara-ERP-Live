
'use client';

import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from '@remixicon/react';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Check,
  ChevronsUpDown,
  Search,
  X,
  LoaderCircleIcon,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from '@/components/ui/alert';

import { Badge, BadgeButton } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import {
  Command,
  CommandCheck,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

import {
  Dialog,
  DialogContent,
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

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Textarea } from '@/components/ui/textarea';
import { MultiSelect } from '@/components/ui/multi-select';

import { usePermissionSelectQuery } from '../../permissions/hooks/use-permission-select-query';
import { RoleSchema } from '../forms/role-schema';

import RoleCustomFields, {
  validateRequiredCustomFields,
} from '../../custom-fields/import-custom-fields';

// ======================================================
// HELPERS
// ======================================================

const getList = (result, keys = []) => {
  if (Array.isArray(result)) return result;

  for (const key of keys) {
    if (Array.isArray(result?.[key])) {
      return result[key];
    }
  }

  if (Array.isArray(result?.data?.data)) {
    return result.data.data;
  }

  if (Array.isArray(result?.data?.roles)) {
    return result.data.roles;
  }

  if (Array.isArray(result?.data)) {
    return result.data;
  }

  return [];
};

const getSelectedIds = (items) => {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      if (
        typeof item === 'string' ||
        typeof item === 'number'
      ) {
        return String(item);
      }

      const id =
        item?.id ??
        item?.currencyid ??
        item?.Taxid ??
        item?.permissionId;

      return id != null ? String(id) : null;
    })
    .filter(Boolean);
};

// Build hierarchical role tree.
const buildRoleTree = (roles, parentId = null, visited = new Set()) => {
  return roles
    .filter((role) => (role.parentId || null) === parentId)
    .filter((role) => !visited.has(role.id))
    .map((role) => {
      const nextVisited = new Set(visited);
      nextVisited.add(role.id);

      return {
        ...role,
        children: buildRoleTree(roles, role.id, nextVisited),
      };
    });
};

// Flatten role tree for dropdown.
const flattenRoleTree = (roles, level = 0) => {
  return roles.flatMap((role) => [
    {
      id: role.id,
      name: role.name,
      level,
    },
    ...flattenRoleTree(role.children || [], level + 1),
  ]);
};

// Get all descendants of a role.
const getRoleDescendantIds = (roles, parentId, visited = new Set()) => {
  if (!parentId || visited.has(parentId)) return [];

  visited.add(parentId);

  const children = roles.filter(
    (role) => role.parentId === parentId
  );

  return children.flatMap((child) => [
    child.id,
    ...getRoleDescendantIds(roles, child.id, visited),
  ]);
};

// ======================================================
// COMPONENT
// ======================================================

const RoleEditDialog = ({
  open,
  closeDialog,
  role,
}) => {
  const queryClient = useQueryClient();

  const [selectedPermissions, setSelectedPermissions] = useState([]);

  const [parentDropdownOpen, setParentDropdownOpen] = useState(false);
  const [parentSearch, setParentSearch] = useState('');

  const { data: permissionList = [] } = usePermissionSelectQuery();

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // ======================================================
  // CURRENCIES
  // ======================================================

  const {
    data: currencies = [],
    isLoading: currenciesLoading,
  } = useQuery({
    queryKey: ['role-currencies'],
    enabled: open,
    queryFn: async () => {
      const response = await apiFetch(
        '/api/finance/currencies?page=1&limit=1000&sort=id&dir=desc'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load currencies.');
      }

      return getList(result, ['data', 'currencies']);
    },
  });

  const currencyOptions = useMemo(
    () =>
      currencies.map((currency) => ({
        label: currency.symbol
          ? `${currency.name} (${currency.symbol})`
          : currency.name,
        value: String(currency.id),
      })),
    [currencies]
  );

  // ======================================================
  // TAX RATES
  // ======================================================

  const {
    data: taxes = [],
    isLoading: taxesLoading,
  } = useQuery({
    queryKey: ['role-tax-rates'],
    enabled: open,
    queryFn: async () => {
      const response = await apiFetch(
        '/api/finance/tax_rates?limit=100&sort=name&dir=asc'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load tax rates.');
      }

      return getList(result, ['data', 'taxes', 'taxRates']);
    },
  });

  const taxOptions = useMemo(
    () =>
      taxes.map((tax) => ({
        label: `${tax.name || tax.taxName || tax.rateName || 'Unnamed Tax'} (${tax.taxrate ?? 0}${tax.type === 'Percent' ? ' %' : ''})`,
        value: String(tax.id),
      })),
    [taxes]
  );

  // ======================================================
  // ALL ROLES
  // ======================================================

  const {
    data: allRoles = [],
    isLoading: rolesLoading,
  } = useQuery({
    queryKey: ['role-parent-options'],
    enabled: open,
    queryFn: async () => {
      const response = await apiFetch(
        '/api/user-management/roles?limit=1000'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load roles.');
      }

      return getList(result, ['data', 'roles']);
    },
  });

  const parentRoleOptions = useMemo(() => {
    let availableRoles = allRoles;

    if (role?.id) {
      const invalidIds = new Set([
        role.id,
        ...getRoleDescendantIds(allRoles, role.id),
      ]);

      availableRoles = allRoles.filter(
        (item) => !invalidIds.has(item.id)
      );
    }

    return flattenRoleTree(buildRoleTree(availableRoles));
  }, [allRoles, role?.id]);

  const filteredParentRoles = useMemo(() => {
    const search = parentSearch.trim().toLowerCase();

    if (!search) return parentRoleOptions;

    return parentRoleOptions.filter((item) =>
      item.name?.toLowerCase().includes(search)
    );
  }, [parentRoleOptions, parentSearch]);

  // ======================================================
  // FORM
  // ======================================================

  const form = useForm({
    resolver: zodResolver(RoleSchema),
    defaultValues: {
      name: '',
      slug: '',
      description: '',
      permissions: [],
      currencyid: [],
      Taxid: [],
      status: true,
      parentId: null,
    },
    mode: 'onSubmit',
  });

  const selectedParentId = form.watch('parentId');

  const selectedParentRole = allRoles.find(
    (item) => String(item.id) === String(selectedParentId)
  );

  // ======================================================
  // RESET FORM WHEN ROLE CHANGES
  // ======================================================

  useEffect(() => {
    if (!open) return;

    const permissionIds = getSelectedIds(role?.permissions);

    form.reset({
      name: role?.name || '',
      slug: role?.slug || '',
      description: role?.description ?? '',
      permissions: permissionIds,
      currencyid: getSelectedIds(role?.currencyid),
      Taxid: getSelectedIds(role?.Taxid),
      status: role?.status ?? true,
      parentId: role?.parentId || null,
    });

    setSelectedPermissions(permissionIds);
    setCustomFields(role?.customFields || {});
    setParentDropdownOpen(false);
    setParentSearch('');
  }, [open, role, form]);

  // ======================================================
  // KEEP PERMISSIONS SYNCHRONIZED
  // ======================================================

  useEffect(() => {
    form.setValue('permissions', selectedPermissions, {
      shouldDirty: false,
    });
  }, [form, selectedPermissions]);

  // ======================================================
  // MUTATION
  // ======================================================

  const mutation = useMutation({
    mutationFn: async (values) => {
      const isEdit = !!role?.id;

      // Validate required custom fields.
      const missingCustomFields = validateRequiredCustomFields(
        customFieldDefinitions,
        customFields
      );

      if (missingCustomFields.length > 0) {
        throw new Error(
          `Please fill in required custom fields: ${missingCustomFields.join(', ')}`
        );
      }

      const url = isEdit
        ? `/api/user-management/roles/${role.id}`
        : '/api/user-management/roles';

      const method = isEdit ? 'PUT' : 'POST';

      const payload = {
        ...values,
        permissions: selectedPermissions,
        currencyid: getSelectedIds(values.currencyid),
        Taxid: getSelectedIds(values.Taxid),
        status: values.status,
        parentId: values.parentId || null,
        customFields,
      };

      const response = await apiFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to save role.');
      }

      return result;
    },

    onSuccess: () => {
      const message = role?.id
        ? 'Role updated successfully'
        : 'Role added successfully';

      toast.custom(
        () => (
          <Alert variant="mono" icon="success">
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>{message}</AlertTitle>
          </Alert>
        ),
        {
          position: 'top-center',
          duration: 5000,
        }
      );

      queryClient.invalidateQueries({
        queryKey: ['user-roles'],
      });

      queryClient.invalidateQueries({
        queryKey: ['role-parent-options'],
      });

      closeDialog();
    },

    onError: (error) => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive">
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>{error.message}</AlertTitle>
          </Alert>
        ),
        {
          position: 'top-center',
          duration: 5000,
        }
      );
    },
  });

  const isProcessing = mutation.status === 'pending';

  // ======================================================
  // SUBMIT
  // ======================================================

  const handleSubmit = (values) => {
    mutation.mutate({
      ...values,
      permissions: selectedPermissions,
      currencyid: getSelectedIds(values.currencyid),
      Taxid: getSelectedIds(values.Taxid),
      status: values.status,
      parentId: values.parentId || null,
      customFields,
    });
  };

  // ======================================================
  // PERMISSIONS
  // ======================================================

  const togglePermissionSelection = (permissionId) => {
    const normalizedId = String(permissionId);

    setSelectedPermissions((previous) =>
      previous.includes(normalizedId)
        ? previous.filter((id) => id !== normalizedId)
        : [...previous, normalizedId]
    );
  };

  // ======================================================
  // CLEAR HELPERS
  // ======================================================

  const clearCurrencies = () => {
    form.setValue('currencyid', [], {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const clearTaxes = () => {
    form.setValue('Taxid', [], {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto"
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>
            {role ? 'Edit Role' : 'Add Role'}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-6"
          >
            {mutation.status === 'error' && (
              <Alert variant="destructive">
                <AlertDescription>
                  {mutation.error.message}
                </AlertDescription>
              </Alert>
            )}

            {/* ROLE NAME */}

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Role Name <span className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Enter role name"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* SLUG */}

            <FormField
              control={form.control}
              name="slug"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Slug <span className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="E.g: users:delete"
                      {...field}
                      disabled={!!role || isProcessing}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* DESCRIPTION */}

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional description"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* PARENT ROLE */}

            <FormField
              control={form.control}
              name="parentId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Parent Role</FormLabel>

                  <Popover
                    open={parentDropdownOpen}
                    onOpenChange={(value) => {
                      setParentDropdownOpen(value);

                      if (!value) setParentSearch('');
                    }}
                  >
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          aria-expanded={parentDropdownOpen}
                          disabled={rolesLoading || isProcessing}
                          className="w-full justify-between font-normal"
                        >
                          <span className="truncate">
                            {rolesLoading
                              ? 'Loading roles...'
                              : field.value
                                ? selectedParentRole?.name || 'Select parent role'
                                : 'Root (No Parent)'}
                          </span>

                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>

                    <PopoverContent
                      align="start"
                      className="w-[var(--radix-popover-trigger-width)] p-0"
                    >
                      <div className="flex items-center border-b px-3">
                        <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />

                        <Input
                          value={parentSearch}
                          onChange={(event) =>
                            setParentSearch(event.target.value)
                          }
                          placeholder="Search roles..."
                          className="h-10 border-0 shadow-none focus-visible:ring-0"
                        />
                      </div>

                      <div className="max-h-56 overflow-y-auto overscroll-contain">
                        <div className="p-1">
                          <button
                            type="button"
                            onClick={() => {
                              field.onChange(null);
                              setParentDropdownOpen(false);
                              setParentSearch('');
                            }}
                            className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                          >
                            <span>Root (No Parent)</span>

                            {!field.value && (
                              <Check className="h-4 w-4" />
                            )}
                          </button>

                          {filteredParentRoles.length > 0 ? (
                            filteredParentRoles.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  field.onChange(item.id);
                                  setParentDropdownOpen(false);
                                  setParentSearch('');
                                }}
                                className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                              >
                                <span
                                  className="truncate"
                                  style={{
                                    paddingLeft: `${item.level * 16}px`,
                                  }}
                                >
                                  {item.level > 0 && (
                                    <span className="mr-1 text-muted-foreground">
                                      {Array(item.level).fill('—').join(' ')}
                                    </span>
                                  )}

                                  {item.name}
                                </span>

                                {field.value === item.id && (
                                  <Check className="ml-2 h-4 w-4 shrink-0" />
                                )}
                              </button>
                            ))
                          ) : (
                            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                              {rolesLoading
                                ? 'Loading roles...'
                                : 'No parent roles found.'}
                            </p>
                          )}
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>

                  <FormMessage />
                </FormItem>
              )}
            />

            {/* CURRENCIES */}

            <FormField
              control={form.control}
              name="currencyid"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currencies</FormLabel>

                  <FormControl>
                    <MultiSelect
                      options={currencyOptions}
                      value={field.value || []}
                      onValueChange={field.onChange}
                      placeholder={
                        currenciesLoading
                          ? 'Loading currencies...'
                          : 'Select currencies'
                      }
                      searchPlaceholder="Search currencies..."
                      disabled={isProcessing || currenciesLoading}
                    />
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />

            {/* TAX RATES */}

            <FormField
              control={form.control}
              name="Taxid"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tax Rates</FormLabel>

                  <FormControl>
                    <MultiSelect
                      options={taxOptions}
                      value={field.value || []}
                      onValueChange={field.onChange}
                      placeholder={
                        taxesLoading
                          ? 'Loading taxes...'
                          : 'Select taxes'
                      }
                      searchPlaceholder="Search taxes..."
                      disabled={isProcessing || taxesLoading}
                    />
                  </FormControl>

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

                  <FormControl>
                    <select
                      value={field.value ? 'true' : 'false'}
                      onChange={(event) =>
                        field.onChange(event.target.value === 'true')
                      }
                      disabled={isProcessing}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />

            {/* PERMISSIONS */}

            <FormField
              control={form.control}
              name="permissions"
              render={() => (
                <FormItem>
                  <FormLabel>Permissions</FormLabel>

                  <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input px-3 py-3 text-2sm text-muted-foreground">
                    {selectedPermissions.length > 0 ? (
                      selectedPermissions.map((permissionId) => {
                        const permission = permissionList?.find(
                          (item) => String(item.id) === String(permissionId)
                        );

                        return (
                          <Badge
                            key={permissionId}
                            variant="secondary"
                          >
                            {permission?.slug || permissionId}

                            <BadgeButton
                              type="button"
                              onClick={() =>
                                togglePermissionSelection(permissionId)
                              }
                              disabled={isProcessing}
                            >
                              <X />
                            </BadgeButton>
                          </Badge>
                        );
                      })
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        No permissions assigned.
                      </span>
                    )}
                  </div>

                  <div className="space-y-0 pt-1">
                    <FormControl>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isProcessing}
                          >
                            Add Permissions
                          </Button>
                        </PopoverTrigger>

                        <PopoverContent
                          className="m-0 w-[200px] p-0"
                          align="start"
                          side="bottom"
                        >
                          <Command>
                            <CommandInput placeholder="Search permissions..." />

                            <CommandList>
                              <CommandEmpty>
                                No permissions found.
                              </CommandEmpty>

                              <CommandGroup>
                                <ScrollArea className="h-[200px]">
                                  {permissionList?.map((permission) => (
                                    <CommandItem
                                      key={permission.id}
                                      onSelect={() =>
                                        togglePermissionSelection(permission.id)
                                      }
                                    >
                                      <span className="grow">
                                        {permission.slug}
                                      </span>

                                      <CommandCheck
                                        className={cn(
                                          selectedPermissions.includes(String(permission.id))
                                            ? 'opacity-100'
                                            : 'opacity-0'
                                        )}
                                      />
                                    </CommandItem>
                                  ))}
                                </ScrollArea>
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </FormControl>
                  </div>

                  <FormMessage />
                </FormItem>
              )}
            />

            {/* CUSTOM FIELDS */}

            <div className="space-y-4 border-t pt-5">
              <div>
                <h3 className="text-base font-semibold">
                  Custom Fields
                </h3>

                <p className="text-sm text-muted-foreground">
                  Additional role Wise information.
                </p>
              </div>

              <RoleCustomFields
                moduleKey="roles"
                roleId={role?.id}
                values={customFields}
                onChange={setCustomFields}
                onFieldsLoaded={(loadedFields) => {
                  setCustomFieldDefinitions(loadedFields);
                }}
              />
            </div>

            {/* FOOTER */}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
                disabled={isProcessing}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={isProcessing}
              >
                {isProcessing && (
                  <LoaderCircleIcon className="animate-spin" />
                )}

                {role ? 'Update Role' : 'Create Role'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default RoleEditDialog;