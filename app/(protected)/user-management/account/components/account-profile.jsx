
"use client";

import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  Check,
  Copy,
  LoaderCircleIcon,
  Eye,
  EyeOff,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { getInitials } from "@/lib/helpers";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardHeading,
  CardTitle,
} from "@/components/ui/card";

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { AccountProfileSchema } from "../forms/account-profile-schema";
import { useAccount } from "./account-context";
export default function AccountDetails() {
  const queryClient = useQueryClient();

  const {
    data: session,
    update: updateSession,
  } = useSession();

  const {
    user,
    updateUser,
  } = useAccount();

  const { copyToClipboard } = useCopyToClipboard();

  const [avatarExistingPreview, setAvatarExistingPreview] = useState(null);

  const [avatarAttachedPreview, setAvatarAttachedPreview] = useState(null);

  const [showCopied, setShowCopied] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const avatarFileRef = useRef(null);

  const safeUser = user ?? {};

  const fullName =
    `${safeUser.firstName || ""} ${safeUser.lastName || ""}`.trim() ||
    safeUser.name ||
    safeUser.email ||
    "User";

  // Countries
  const {
    data: countries = [],
    isLoading: countriesLoading,
  } = useQuery({
    queryKey: ["countries"],
    queryFn: async () => {
      const response = await apiFetch(
        "/api/countries?limit=100&sort=name&dir=asc"
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.message || "Unable to load countries."
        );
      }

      return Array.isArray(result)
        ? result
        : result.data || result.countries || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Form
  const form = useForm({
    resolver: zodResolver(AccountProfileSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      country: "",
      email: "",
      password: "",
      confirmPassword: "",
      avatarFile: null,
      avatarAction: "",
    },
    mode: "onSubmit",
  });

  // Reset form when user data loads or changes
  useEffect(() => {
    if (!user) return;

    setAvatarExistingPreview(user.avatar || null);
    setAvatarAttachedPreview(null);

    form.reset({
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      country: user.country || "",
      email: user.email || "",
      password: "",
      confirmPassword: "",
      avatarFile: null,
      avatarAction: "",
    });

    if (avatarFileRef.current) {
      avatarFileRef.current.value = "";
    }
  }, [user, form]);

  // Copy User ID
  const handleCopyUserId = () => {
    if (!user?.id) return;

    copyToClipboard(user.id);
    setShowCopied(true);

    setTimeout(() => {
      setShowCopied(false);
    }, 2000);
  };

  // Update account
  const mutation = useMutation({
    mutationFn: async (values) => {
      const formData = new FormData();

      formData.append("firstName", values.firstName || "");
      formData.append("lastName", values.lastName || "");
      formData.append("country", values.country || "");
      formData.append("email", values.email || "");
      formData.append("password", values.password || "");
      formData.append("confirmPassword", values.confirmPassword || "");
      formData.append(
        "avatarAction",
        values.avatarAction || ""
      );

      if (values.avatarFile instanceof File) {
        formData.append("avatarFile", values.avatarFile);
      }

      const response = await apiFetch(
        "/api/user-management/account/profile",
        {
          method: "POST",
          body: formData,
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.message || "Unable to update account."
        );
      }

      return result;
    },

    onSuccess: async (updatedUser) => {
      const savedUser =
        updatedUser?.user ||
        updatedUser?.data ||
        updatedUser;

      if (savedUser && typeof savedUser === "object") {
        // Update account context
        updateUser(savedUser);

        // Update avatar preview
        setAvatarExistingPreview(savedUser.avatar || null);
        setAvatarAttachedPreview(null);

        // Reset form with saved values
        form.reset({
          firstName: savedUser.firstName || "",
          lastName: savedUser.lastName || "",
          country: savedUser.country || "",
          email: savedUser.email || "",
          avatarFile: null,
          avatarAction: "",
        });

        if (avatarFileRef.current) {
          avatarFileRef.current.value = "";
        }

        // Update NextAuth session
        if (session) {
          await updateSession({
            user: {
              firstName: savedUser.firstName,
              lastName: savedUser.lastName,
              name: savedUser.name,
              email: savedUser.email,
              avatar: savedUser.avatar,
              country: savedUser.country,
            },
          });
        }
      }

      await queryClient.invalidateQueries({
        queryKey: ["account-profile"],
      });

      await queryClient.invalidateQueries({
        queryKey: ["user-users"],
      });

      toast.custom(() => (
        <Alert variant="mono" icon="success">
          <AlertIcon>
            <RiCheckboxCircleFill />
          </AlertIcon>
          <AlertTitle>
            Account updated successfully
          </AlertTitle>
        </Alert>
      ));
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
        { position: "top-center" }
      );
    },
  });

  const isProcessing = mutation.isPending;

  // Remove avatar
  const handleRemoveAvatar = () => {
    setAvatarExistingPreview(null);
    setAvatarAttachedPreview(null);

    form.setValue("avatarFile", null, {
      shouldDirty: true,
    });

    form.setValue("avatarAction", "remove", {
      shouldDirty: true,
    });

    if (avatarFileRef.current) {
      avatarFileRef.current.value = "";
    }

    form.trigger("avatarFile");
  };

  // Cancel selected avatar
  const handleCancelAvatar = () => {
    setAvatarAttachedPreview(null);
    setAvatarExistingPreview(user?.avatar || null);

    form.setValue("avatarFile", null, {
      shouldDirty: true,
    });

    form.setValue("avatarAction", "", {
      shouldDirty: true,
    });

    if (avatarFileRef.current) {
      avatarFileRef.current.value = "";
    }
  };

  // Select avatar
  const handleChangeAvatar = (event, field) => {
    const file = event.target.files?.[0] || null;

    if (!file) return;

    field.onChange(file);

    form.setValue("avatarFile", file, {
      shouldDirty: true,
    });

    form.setValue("avatarAction", "save", {
      shouldDirty: true,
    });

    const reader = new FileReader();

    reader.onload = () => {
      setAvatarAttachedPreview(reader.result);
    };

    reader.readAsDataURL(file);
  };

  // Reset form
  const handleFormReset = () => {
    form.reset({
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      country: user?.country || "",
      email: user?.email || "",
      password: "",
      confirmPassword: "",
      avatarFile: null,
      avatarAction: "",
    });

    setAvatarAttachedPreview(null);
    setAvatarExistingPreview(user?.avatar || null);

    if (avatarFileRef.current) {
      avatarFileRef.current.value = "";
    }
  };

  const handleSubmit = (values) => {
    mutation.mutate(values);
  };

  const avatarSrc =
    avatarAttachedPreview ||
    avatarExistingPreview ||
    undefined;

  const lastSignIn = user?.lastSignInAt
    ? new Date(user.lastSignInAt).toLocaleString()
    : "Never";

  const emailVerified = Boolean(user?.emailVerifiedAt);

  return (
    <Card>
      <CardHeader className="py-4">
        <CardHeading>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Manage your account profile information
          </CardDescription>
        </CardHeading>
      </CardHeader>

      <CardContent className="py-8">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="mx-auto space-y-6 lg:w-[500px]"
          >
            {/* Avatar */}
            <FormField
              control={form.control}
              name="avatarFile"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center gap-5">
                    <Avatar className="size-24 shrink-0">
                      {avatarSrc && (
                        <AvatarImage
                          src={avatarSrc}
                          alt={fullName}
                          className="object-cover"
                        />
                      )}

                      <AvatarFallback className="text-2xl">
                        {getInitials(fullName)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0">
                      <FormLabel>Profile Avatar</FormLabel>

                      <FormControl>
                        <div className="my-1.5 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              avatarFileRef.current?.click()
                            }
                          >
                            Attach Image
                          </Button>

                          {avatarAttachedPreview && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={handleCancelAvatar}
                            >
                              Cancel
                            </Button>
                          )}

                          {user?.avatar &&
                            avatarExistingPreview &&
                            !avatarAttachedPreview && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={handleRemoveAvatar}
                              >
                                Remove
                              </Button>
                            )}
                        </div>
                      </FormControl>

                      <input
                        ref={avatarFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="hidden"
                        onChange={(event) =>
                          handleChangeAvatar(event, field)
                        }
                      />

                      <FormDescription>
                        PNG, JPEG, GIF, or WebP. Maximum size: 1 MB.
                      </FormDescription>

                      <FormMessage />
                    </div>
                  </div>
                </FormItem>
              )}
            />

            {/* First Name */}
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>First Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Enter first name"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Last Name */}
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Last Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Enter last name"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Country */}
            <FormField
              control={form.control}
              name="country"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Country <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <select
                      {...field}
                      disabled={countriesLoading || isProcessing}
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="">
                        {countriesLoading
                          ? "Loading countries..."
                          : "Select country"}
                      </option>

                      {countries.map((country) => (
                        <option
                          key={country.id}
                          value={country.id}
                        >
                          {country.name}
                        </option>
                      ))}
                    </select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {/* Role - Read Only */}
            <FormItem>
              <FormLabel>Role</FormLabel>

              <div className="flex items-center gap-2">
                <Input
                  value={user?.role?.name || "Not available"}
                  readOnly
                  disabled
                />

                {user?.UserRole?.isProtected && (
                  <Badge variant="secondary">
                    System
                  </Badge>
                )}
              </div>
            </FormItem>
            {/* Email */}
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FormLabel>Email Address<span className="text-destructive">*</span></FormLabel>

                    <Badge
                      variant="outline"
                      className={
                        emailVerified
                          ? "text-success"
                          : "text-warning"
                      }
                    >
                      {emailVerified
                        ? "Verified"
                        : "Not Verified"}
                    </Badge>
                  </div>

                  <FormControl>
                    <Input
                      type="email"
                      placeholder="Enter email address"
                      {...field}
                    />
                  </FormControl>

                  <FormDescription>
                    Changing your email address should require
                    verification of the new address.
                  </FormDescription>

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


            {/* Status - Read Only */}
            <FormItem>
              <FormLabel>Status</FormLabel>

              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={
                    user?.status === "ACTIVE"
                      ? "text-success"
                      : "text-muted-foreground"
                  }
                >
                  {user?.status || "Not available"}
                </Badge>

                {user?.isTrashed && (
                  <Badge variant="destructive">
                    Trashed
                  </Badge>
                )}
              </div>
            </FormItem>

            {/* Last Sign In - Read Only */}
            <FormItem>
              <FormLabel>Last Sign In</FormLabel>
              <Input value={lastSignIn} readOnly disabled />
            </FormItem>

            {/* User ID 
            <FormItem>
              <FormLabel>User ID</FormLabel>

              <div className="flex items-center gap-2">
                <Badge
                  variant="secondary"
                  className="min-w-0 flex-1 justify-between gap-2 px-3 py-2"
                >
                  <span className="truncate">
                    {user?.id || "Not available"}
                  </span>

                  {showCopied && (
                    <Check className="size-4 shrink-0 text-success" />
                  )}
                </Badge>

                <TooltipProvider>
                  <Tooltip delayDuration={50}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        onClick={handleCopyUserId}
                        disabled={!user?.id}
                      >
                        {showCopied ? (
                          <Check className="size-4" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </Button>
                    </TooltipTrigger>

                    <TooltipContent>
                      {showCopied ? "Copied" : "Copy User ID"}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </FormItem>*/}

            {/* Action Buttons */}
            <div className="flex justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleFormReset}
                disabled={isProcessing}
              >
                Reset
              </Button>

              <Button
                type="submit"
                disabled={
                  !form.formState.isDirty || isProcessing
                }
              >
                {isProcessing && (
                  <LoaderCircleIcon className="mr-2 size-4 animate-spin" />
                )}
                Save Profile
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}