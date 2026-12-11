"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";

import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";

import { Button } from "@/components/ui/button";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { SelectSearch } from "@/components/ui/select-search";
import { LoaderCircleIcon, Eye, EyeOff } from "lucide-react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useRoleSelectQuery } from "../../../roles/hooks/use-role-select-query";
import { UserStatusProps } from "../../constants/status";
import { UserProfileSchema } from "../forms/user-profile-schema";
import UserCustomFields, { validateRequiredCustomFields, } from "../../custom-fields/import-custom-fields";
const getDefaultValues = (user) => ({
  firstName: user?.firstName || "",
  lastName: user?.lastName || "",
  country: user?.country || "",
  email: user?.email || "",
  roleId: user?.roleId || "",
  status: user?.status || "",
  password: "",
  confirmPassword: "",
  avatar: null,
});

const UserProfileEditDialog = ({ open, closeDialog, user }) => {
  const queryClient = useQueryClient();

  // Fetch roles
  const { data: roleList } = useRoleSelectQuery();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  // Fetch countries
  const {
    data: countryList = [],
    isLoading: countriesLoading,
    isError: countriesError,
  } = useQuery({
    queryKey: ["countries"],
    queryFn: async () => {
      const response = await apiFetch(
        "/api/countries?limit=100&sort=name&dir=asc",
      );

      if (!response.ok) {
        throw new Error("Failed to fetch countries");
      }

      const result = await response.json();

      return Array.isArray(result)
        ? result
        : result.data || result.countries || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Form
  const form = useForm({
    resolver: zodResolver(UserProfileSchema),
    defaultValues: getDefaultValues(user),
    mode: "onSubmit",
  });

  // Reset form whenever dialog opens
  useEffect(() => {
    if (open && user) {
      form.reset(getDefaultValues(user));
    }
  }, [open, user, form]);

  // Update user
  const mutation = useMutation({
    mutationFn: async (values) => {
      const formData = new FormData();

      formData.append("firstName", values.firstName.trim());
      formData.append("lastName", values.lastName.trim());
      formData.append("country", values.country);
      formData.append("email", values.email.trim());
      formData.append("roleId", values.roleId);
      formData.append("status", values.status);
      formData.append("customFields", JSON.stringify(customFields ?? {}));
      formData.append("password", values.password || "");
      formData.append("confirmPassword", values.confirmPassword || "");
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
      if (values.avatar instanceof File) {
        formData.append("avatar", values.avatar);
      }

      const response = await apiFetch(`/api/user-management/users/${user.id}`, {
        method: "PUT",
        body: formData,
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.message || "Unable to update user.");
      }

      return result;
    },

    onSuccess: async () => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="success">
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>User updated successfully</AlertTitle>
          </Alert>
        ),
        {
          position: "top-center",
        },
      );

      await queryClient.invalidateQueries({
        queryKey: ["user-users"],
      });

      await queryClient.invalidateQueries({
        queryKey: ["user-user"],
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
          position: "top-center",
        },
      );
    },
  });

  const isProcessing = mutation.isPending;

  const handleSubmit = (values) => {
    mutation.mutate(values);
  };

  const handleClose = () => {
    if (!isProcessing) {
      closeDialog();
    }
  };

  return (
   <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit User</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)}>
            <DialogBody className="space-y-5 pt-2.5">
              {/* Error Message */}
              {mutation.isError && (
                <Alert variant="destructive">
                  <AlertDescription>{mutation.error.message}</AlertDescription>
                </Alert>
              )}

              {/* First Name and Last Name */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First Name <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input placeholder="Enter first name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last Name <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input placeholder="Enter last name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Country and Role */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="country"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Country <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <SelectSearch
                          value={field.value}
                          onValueChange={field.onChange}
                          options={[
                            {
                              label: "Select country",
                              value: "",
                            },
                            ...countryList.map((country) => ({
                              label: country.name,
                              value: country.id,
                            })),
                          ]}
                          placeholder={
                            countriesLoading
                              ? "Loading countries..."
                              : countriesError
                                ? "Failed to load countries"
                                : "Select country"
                          }
                          searchPlaceholder="Search country..."
                          disabled={countriesLoading || countriesError}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="roleId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Role <span className="text-destructive">*</span></FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a role" />
                          </SelectTrigger>
                        </FormControl>

                        <SelectContent>
                          <SelectGroup>
                            {roleList?.map((role) => (
                              <SelectItem key={role.id} value={role.id}>
                                {role.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Email */}
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="Enter user email"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Password and Confirm Password */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>New Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter new password"
                            autoComplete="new-password"
                            className="pr-10"
                            {...field}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Confirm New Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showConfirmPassword ? "text" : "password"}
                            placeholder="Confirm new password"
                            autoComplete="new-password"
                            className="pr-10"
                            {...field}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            aria-label={
                              showConfirmPassword
                                ? "Hide confirm password"
                                : "Show confirm password"
                            }
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Leave both password fields blank if you don't want to change the
                current password. A new password must contain at least 8
                characters, one uppercase letter, one lowercase letter, one
                number, and one special character.
              </p>

              {/* Avatar */}
              <FormField
                control={form.control}
                name="avatar"
                render={({ field: { onChange, value, ...field } }) => (
                  <FormItem>
                    <FormLabel>Avatar</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="file"
                        value=""
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(event) => {
                          onChange(event.target.files?.[0] || null);
                        }}
                      />
                    </FormControl>

                    {value instanceof File && (
                      <p className="text-xs text-muted-foreground">
                        Selected: {value.name}
                      </p>
                    )}

                    <FormMessage />

                    <p className="text-xs text-muted-foreground">
                      JPG, PNG or WEBP. Maximum file size: 5MB.
                    </p>
                  </FormItem>
                )}
              />

              {/* Status */}
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status <span className="text-destructive">*</span></FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a status" />
                        </SelectTrigger>
                      </FormControl>

                      <SelectContent>
                        <SelectGroup>
                          {Object.entries(UserStatusProps).map(
                            ([status, { label }]) => (
                              <SelectItem key={status} value={status}>
                                {label}
                              </SelectItem>
                            ),
                          )}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {/* CUSTOM FIELDS */}

              <div className="space-y-4 border-t pt-5">
                <div>
                  <h3 className="text-base font-semibold">Custom Fields</h3>

                  <p className="text-sm text-muted-foreground">
                    Additional user information.
                  </p>
                </div>

                <UserCustomFields
                  moduleKey="users"
                  values={customFields}
                  onChange={setCustomFields}
                  onFieldsLoaded={(loadedFields) => {
                    setCustomFieldDefinitions(loadedFields);
                    setCustomFieldsReady(true);
                  }}
                />
              </div>
            </DialogBody>

            <DialogFooter>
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
                disabled={!form.formState.isDirty || isProcessing}
              >
                {isProcessing && (
                  <LoaderCircleIcon className="mr-2 size-4 animate-spin" />
                )}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default UserProfileEditDialog;