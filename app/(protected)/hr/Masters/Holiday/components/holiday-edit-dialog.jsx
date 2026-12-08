"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { CalendarDays, LoaderCircleIcon } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { cn } from "@/lib/utils";

import { apiFetch } from "@/lib/api";

import { Button } from "@/components/ui/button";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import HolidayCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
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
export default function HolidayEditDialog({
  open,
  closeDialog,
  onSuccess,
  Holiday,
}) {
  const queryClient = useQueryClient();
  // CUSTOM FIELDS

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);

  const form = useForm({
    resolver: zodResolver(HolidayAddSchema),
    defaultValues: DEFAULT_FORM,
    mode: "onSubmit",
  });

  // =========================================
  // LOAD HOLIDAY DATA
  // =========================================

  useEffect(() => {
    if (!open) return;

    form.reset({
      name: Holiday?.name ?? "",
      fromDate: Holiday?.fromDate
        ? String(Holiday.fromDate).slice(0, 10)
        : "",
      toDate: Holiday?.toDate
        ? String(Holiday.toDate).slice(0, 10)
        : "",
      description: Holiday?.description ?? "",
      status:
        Holiday?.status === false || Holiday?.status === "false"
          ? "false"
          : "true",
    });

    // Load existing custom fields when editing.
    setCustomFields(parseCustomFields(Holiday?.customFields));
  }, [open, Holiday, form]);

  // =========================================
  // UPDATE MUTATION
  // =========================================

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
        throw new Error(
          result.message || "Failed to update holiday."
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
            <AlertTitle>Holiday updated successfully.</AlertTitle>
          </Alert>
        ),
        {
          position: "top-center",
        }
      );

      closeDialog?.();

      if (typeof onSuccess === "function") {
        await onSuccess(result.data);
      }

      await queryClient.invalidateQueries({
        queryKey: ["holiday-holidays"],
      });
    },

    onError: (error) => {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>
              {error.message || "Unable to update holiday."}
            </AlertTitle>
          </Alert>
        ),
        {
          position: "top-center",
        }
      );
    },
  });

  const isProcessing = mutation.isPending;

  // =========================================
  // SAVE
  // =========================================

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

  // =========================================
  // CLOSE
  // =========================================

  const handleClose = () => {
    if (isProcessing) return;

    form.reset(DEFAULT_FORM);
    closeDialog?.();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          handleClose();
        }
      }}
    >
      <DialogContent>
        <form className="flex flex-col h-full max-h-[90vh]" onSubmit={form.handleSubmit(handleSave)}>
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Edit Holiday
            </DialogTitle>

            <DialogDescription>
              Update holiday information.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              <DialogBody className="space-y-6 min-h-0 flex-1 py-0 mb-5 pe-3">
                {/* HOLIDAY NAME */}

                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Holiday Name
                        <span className="text-destructive">*</span>
                      </FormLabel>

                      <FormControl>
                        <Input
                          placeholder="Enter holiday name"
                          maxLength={255}
                          {...field}
                        />
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* FROM DATE */}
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
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !field.value && "text-muted-foreground"
                                )}
                              >
                                <CalendarDays className="mr-2 size-4" />

                                {selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? format(selectedDate, "MMM dd, yyyy")
                                  : "Pick a from date"}
                              </Button>
                            </FormControl>
                          </PopoverTrigger>

                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={
                                selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              defaultMonth={
                                selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              onSelect={(date) => {
                                field.onChange(date ? format(date, "yyyy-MM-dd") : "");

                                // Clear To Date if it becomes earlier than From Date.
                                const toDate = form.getValues("toDate");

                                if (date && toDate && toDate < format(date, "yyyy-MM-dd")) {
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

                {/* TO DATE */}
                <FormField
                  control={form.control}
                  name="toDate"
                  render={({ field }) => {
                    const selectedDate = field.value
                      ? parseISO(field.value)
                      : undefined;

                    const fromDate = form.watch("fromDate");

                    const minDate = fromDate
                      ? parseISO(fromDate)
                      : undefined;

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
                                className={cn(
                                  "w-full justify-start text-left font-normal",
                                  !field.value && "text-muted-foreground"
                                )}
                              >
                                <CalendarDays className="mr-2 size-4" />

                                {selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? format(selectedDate, "MMM dd, yyyy")
                                  : "Pick a to date"}
                              </Button>
                            </FormControl>
                          </PopoverTrigger>

                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={
                                selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : undefined
                              }
                              defaultMonth={
                                selectedDate && !Number.isNaN(selectedDate.getTime())
                                  ? selectedDate
                                  : minDate
                              }
                              disabled={(date) =>
                                !!minDate && date < minDate
                              }
                              onSelect={(date) => {
                                field.onChange(date ? format(date, "yyyy-MM-dd") : "");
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

                {/* DESCRIPTION */}

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>

                      <FormControl>
                        <Textarea
                          placeholder="Enter holiday description"
                          maxLength={1000}
                          rows={3}
                          {...field}
                          value={field.value ?? ""}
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
                      <FormLabel>Status</FormLabel>

                      <FormControl>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>

                          <SelectContent>
                            <SelectItem value="true">
                              Active
                            </SelectItem>

                            <SelectItem value="false">
                              Inactive
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* CUSTOM FIELDS */}
                <div className="space-y-4 border-t pt-5">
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
              </DialogBody>

            </ScrollArea>
          </Form>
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
                    (
                      !form.formState.isDirty &&
                      JSON.stringify(customFields) ===
                      JSON.stringify(parseCustomFields(Holiday?.customFields))
                    ) ||
                    isProcessing ||
                    !customFieldsReady
                  }
                >
                  {isProcessing && (
                    <LoaderCircleIcon className="animate-spin" />
                  )}
                  Update Holiday
                </Button>
              </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}