"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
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
import { LoaderCircleIcon, Eye, EyeOff } from "lucide-react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useRoleSelectQuery } from "../../roles/hooks/use-role-select-query";
import { UserAddSchema } from "../forms/user-add-schema";
import { SelectSearch } from "@/components/ui/select-search";
import UserCustomFields, { validateRequiredCustomFields, } from "../custom-fields/import-custom-fields";
const defaultValues = {
  firstName: "",
  lastName: "",
  country: "",
  email: "",
  password: "",
  confirmPassword: "",
  roleId: "",
  avatar: null,
};
const UserAddDialog = ({ open, closeDialog, onSuccess }) => {
  const queryClient = useQueryClient();
  const { data: roleList } = useRoleSelectQuery();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  // Fetch countries inside the component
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

  const form = useForm({
    resolver: zodResolver(UserAddSchema),
    defaultValues,
    mode: "onSubmit",
  });
  useEffect(() => {
    if (open) {
      form.reset(defaultValues);
    }
  }, [open, form]);

  const mutation = useMutation({
    mutationFn: async (values) => {
      const formData = new FormData();

      formData.append("firstName", values.firstName.trim());
      formData.append("lastName", values.lastName.trim());
      formData.append("country", values.country);
      formData.append("email", values.email.trim());
      formData.append("password", values.password);
      formData.append("confirmPassword", values.confirmPassword);
      formData.append("roleId", values.roleId);
      formData.append("customFields", JSON.stringify(customFields ?? {}));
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

      const response = await apiFetch("/api/user-management/users", {
        method: "POST",
        body: formData,
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.message || "Unable to create user");
      }

      return result;
    },

    onSuccess: async () => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>User added successfully</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      closeDialog();

      if (typeof onSuccess === "function") {
        await onSuccess();
      }

      await queryClient.invalidateQueries({
        queryKey: ["user-users"],
      });

      form.reset(defaultValues);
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
        { position: "top-center" },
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
          <DialogTitle>Add User</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)}>
            <DialogBody className="space-y-5 pt-2.5">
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter password"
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
                      <FormLabel>Confirm Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showConfirmPassword ? "text" : "password"}
                            placeholder="Confirm password"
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
                Password must contain at least 8 characters, one uppercase
                letter, one lowercase letter, one number, and one special
                character.
              </p>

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
                        accept="image/png,image/jpeg,image/jpg,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0] || null;
                          onChange(file);
                        }}
                      />
                    </FormControl>
                    {value instanceof File && (
                      <p className="text-xs text-muted-foreground">
                        Selected: {value.name}
                      </p>
                    )}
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
                Add User
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default UserAddDialog;