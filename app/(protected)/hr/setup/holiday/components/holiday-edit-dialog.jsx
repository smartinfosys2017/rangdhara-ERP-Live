"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarDays, LoaderCircleIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

import HolidayCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";
import { HolidayAddSchema } from "../forms/holiday-add-schema";

const DEFAULT_FORM = {
  name: "",
  fromDate: "",
  toDate: "",
  description: "",
  status: "true",
};

const parseCustomFields = (value) => {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value) ? value : {};
};

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

const showErrorToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="destructive" close={false}>
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

/**
 * Edit Holiday modal using a 2-column scrollable layout matching /inventory/item_master.
 */
export default function HolidayEditDialog({
  open,
  closeDialog,
  onSuccess,
  Holiday,
}) {
  const queryClient = useQueryClient();

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);

  const form = useForm({
    resolver: zodResolver(HolidayAddSchema),
    defaultValues: DEFAULT_FORM,
    mode: "onSubmit",
  });

  useEffect(() => {
    if (!open) return;

    form.reset({
      name: Holiday?.name ?? "",
      fromDate: Holiday?.fromDate ? String(Holiday.fromDate).slice(0, 10) : "",
      toDate: Holiday?.toDate ? String(Holiday.toDate).slice(0, 10) : "",
      description: Holiday?.description ?? "",
      status:
        Holiday?.status === false || Holiday?.status === "false"
          ? "false"
          : "true",
    });

    setCustomFields(parseCustomFields(Holiday?.customFields));
  }, [open, Holiday, form]);

  const mutation = useMutation({
    mutationFn: async (values) => {
      if (!Holiday?.id) {
        throw new Error("Holiday ID is missing.");
      }

      const holidayData = {
        id: Holiday.id,
        name: values.name.trim(),
        fromDate: values.fromDate,
        toDate: values.toDate,
        description: (values.description ?? "").trim(),
        status: values.status === "true",
        customFields: customFields ?? {},
      };

      const response = await apiFetch("/api/hr/Holiday", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(holidayData),
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to update holiday.");
      }

      return result;
    },

    onSuccess: async (result) => {
      showSuccessToast("Holiday updated successfully.");
      closeDialog?.();

      if (typeof onSuccess === "function") {
        await onSuccess(result.data);
      }

      await queryClient.invalidateQueries({
        queryKey: ["holiday-holidays"],
      });
    },

    onError: (error) => {
      showErrorToast(error.message || "Unable to update holiday.");
    },
  });

  const isProcessing = mutation.isPending;

  const handleSave = (values) => {
    if (!customFieldsReady) {
      toast.error("Please wait until custom fields finish loading.");
      return;
    }

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields,
    );

    if (missingCustomFields.length > 0) {
      toast.error(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
      );
      return;
    }

    mutation.mutate(values);
  };

  const handleClose = () => {
    if (isProcessing) return;

    form.reset(DEFAULT_FORM);
    closeDialog?.();
  };

  const isUnchanged =
    !form.formState.isDirty &&
    JSON.stringify(customFields) ===
      JSON.stringify(parseCustomFields(Holiday?.customFields));

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Edit Holiday</DialogTitle>
          <DialogDescription>Update holiday information.</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSave)}>
            <DialogBody className="space-y-6">
              <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
                {/* Holiday Name */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Holiday Name <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter holiday name"
                          maxLength={255}
                          disabled={isProcessing}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Status */}
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                          disabled={isProcessing}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="true">Active</SelectItem>
                            <SelectItem value="false">Inactive</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* From Date */}
                <FormField
                  control={form.control}
                  name="fromDate"
                  render={({ field }) => {
                    const selectedDate = field.value
                      ? parseISO(field.value)
                      : undefined;

                    return (
                      <FormItem>
                        <FormLabel>
                          From Date <span className="text-destructive">*</span>
                        </FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                type="button"
                                mode="input"
                                variant="outline"
                                disabled={isProcessing}
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !field.value && "text-muted-foreground",
                                )}
                              >
                                <CalendarDays className="mr-2 size-4" />
                                {selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? format(selectedDate, "MMM dd, yyyy")
                                  : "Pick a from date"}
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={
                                selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              defaultMonth={
                                selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              onSelect={(date) => {
                                const formatted = date
                                  ? format(date, "yyyy-MM-dd")
                                  : "";
                                field.onChange(formatted);

                                const toDate = form.getValues("toDate");
                                if (formatted && toDate && toDate < formatted) {
                                  form.setValue("toDate", "", {
                                    shouldDirty: true,
                                    shouldValidate: true,
                                  });
                                }
                              }}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                {/* To Date */}
                <FormField
                  control={form.control}
                  name="toDate"
                  render={({ field }) => {
                    const selectedDate = field.value
                      ? parseISO(field.value)
                      : undefined;
                    const fromDate = form.watch("fromDate");
                    const minDate = fromDate ? parseISO(fromDate) : undefined;

                    return (
                      <FormItem>
                        <FormLabel>
                          To Date <span className="text-destructive">*</span>
                        </FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                type="button"
                                mode="input"
                                variant="outline"
                                disabled={isProcessing}
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !field.value && "text-muted-foreground",
                                )}
                              >
                                <CalendarDays className="mr-2 size-4" />
                                {selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? format(selectedDate, "MMM dd, yyyy")
                                  : "Pick a to date"}
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={
                                selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              defaultMonth={
                                selectedDate &&
                                !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : minDate
                              }
                              disabled={(date) => !!minDate && date < minDate}
                              onSelect={(date) => {
                                field.onChange(
                                  date ? format(date, "yyyy-MM-dd") : "",
                                );
                              }}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                {/* Description */}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="col-span-1 sm:col-span-2">
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Enter holiday description"
                          maxLength={1000}
                          rows={3}
                          disabled={isProcessing}
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Custom Fields */}
                <div className="col-span-1 space-y-4 border-t pt-5 sm:col-span-2">
                  <div>
                    <h3 className="text-base font-semibold">Custom Fields</h3>
                    <p className="text-sm text-muted-foreground">
                      Additional holiday information.
                    </p>
                  </div>

                  <HolidayCustomFields
                    moduleKey="holiday"
                    moduleField="human_resource"
                    values={customFields}
                    onChange={setCustomFields}
                    onFieldsLoaded={(loadedFields) => {
                      setCustomFieldDefinitions(loadedFields);
                      setCustomFieldsReady(true);
                    }}
                  />
                </div>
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
                disabled={isUnchanged || isProcessing || !customFieldsReady}
              >
                {isProcessing && <LoaderCircleIcon className="animate-spin" />}
                Update Holiday
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
