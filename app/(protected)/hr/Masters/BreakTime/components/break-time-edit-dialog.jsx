"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";
import {
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { LoaderCircleIcon, Clock3 } from "lucide-react";
import { parseTime } from "@internationalized/date";

import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, InputAddon, InputGroup } from "@/components/ui/input";
import { DateInput, TimeField } from "@/components/ui/datefield";
import { ScrollArea } from "@/components/ui/scroll-area";

import {
  Dialog,
  DialogContent,
  DialogBody,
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

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { BreakTimeAddSchema } from "../forms/break-time-add-schema";

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";

const DEFAULT_FORM = {
  name: "",
  fromTime: "",
  toTime: "",
  breakType: "paid",
  durationMinutes: "",
  isFlexible: false,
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

export default function BreakTimeEditDialog({
  open,
  closeDialog,
  onSuccess,
  BreakTime,
}) {
  const queryClient = useQueryClient();

  // CUSTOM FIELDS
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const form = useForm({
    resolver: zodResolver(BreakTimeAddSchema),
    defaultValues: DEFAULT_FORM,
    mode: "onSubmit",
  });

  // RESET FORM AND CUSTOM FIELDS
  useEffect(() => {
    if (!open || !BreakTime) return;

    form.reset({
      name: BreakTime.name ?? "",
      fromTime: BreakTime.fromTime
        ? String(BreakTime.fromTime).slice(0, 5)
        : "",
      toTime: BreakTime.toTime
        ? String(BreakTime.toTime).slice(0, 5)
        : "",
      breakType: BreakTime.breakType ?? "paid",
      durationMinutes:
        BreakTime.durationMinutes != null
          ? String(BreakTime.durationMinutes)
          : "",
      isFlexible: Boolean(BreakTime.isFlexible),
      status:
        BreakTime.status === false ||
        BreakTime.status === "false"
          ? "false"
          : "true",
    });

    setCustomFields(parseCustomFields(BreakTime.customFields));
    setCustomFieldDefinitions([]);
  }, [open, BreakTime, form]);

  // MUTATION
  const mutation = useMutation({
    mutationFn: async (values) => {
      if (!BreakTime?.id) {
        throw new Error("Rest/Break Time ID is missing.");
      }

      const missingCustomFields = validateRequiredCustomFields(
        customFieldDefinitions,
        customFields,
      );

      if (missingCustomFields.length > 0) {
        throw new Error(
          `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
        );
      }

      const breakTimeData = {
        id: BreakTime.id,
        name: values.name.trim(),
        fromTime: values.fromTime,
        toTime: values.toTime,
        breakType: values.breakType,
        durationMinutes:
          values.durationMinutes === "" ||
          values.durationMinutes == null
            ? null
            : Number(values.durationMinutes),
        isFlexible: Boolean(values.isFlexible),
        status: values.status === "true",
        customFields: customFields ?? {},
      };

      const response = await apiFetch("/api/hr/BreakTime", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(breakTimeData),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to update rest/break time.",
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
            <AlertTitle>
              Rest/Break time updated successfully.
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      closeDialog?.();

      if (typeof onSuccess === "function") {
        await onSuccess(result.data);
      }

      await queryClient.invalidateQueries({
        queryKey: ["break-time-break-times"],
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
              {error.message || "Unable to update rest/break time."}
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );
    },
  });

  const isProcessing = mutation.isPending;

  const handleSave = (values) => {
    mutation.mutate(values);
  };

  const handleClose = () => {
    if (isProcessing) return;

    form.reset(DEFAULT_FORM);
    setCustomFields({});
    setCustomFieldDefinitions([]);
    closeDialog?.();
  };

  const hasStandardChanges = form.formState.isDirty;

  const hasCustomFieldChanges =
    JSON.stringify(customFields ?? {}) !==
    JSON.stringify(parseCustomFields(BreakTime?.customFields));

  const hasChanges =
    hasStandardChanges || hasCustomFieldChanges;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSave)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {/* FIXED HEADER */}
            <DialogHeader className="shrink-0">
              <DialogTitle className="text-xl font-bold">
                Edit Rest/Break Time
              </DialogTitle>

              <DialogDescription>
                Update rest/break time information.
              </DialogDescription>
            </DialogHeader>

            {/* SCROLLABLE CONTENT */}
            <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
              <DialogBody className="space-y-6 pt-0 px-0">
                {/* REST/BREAK TIME NAME */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Rest/Break Time Name{" "}
                        <span className="text-destructive">*</span>
                      </FormLabel>

                      <FormControl>
                        <Input
                          placeholder="Enter rest/break time name"
                          maxLength={255}
                          {...field}
                        />
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* FROM TIME */}
                <FormField
                  control={form.control}
                  name="fromTime"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        From Time{" "}
                        <span className="text-destructive">*</span>
                      </FormLabel>

                      <FormControl>
                        <InputGroup className="w-full">
                          <InputAddon mode="icon">
                            <Clock3 />
                          </InputAddon>

                          <TimeField
                            value={
                              field.value
                                ? parseTime(field.value)
                                : null
                            }
                            onChange={(time) =>
                              field.onChange(
                                time
                                  ? `${String(time.hour).padStart(2, "0")}:${String(
                                      time.minute,
                                    ).padStart(2, "0")}`
                                  : "",
                              )
                            }
                          >
                            <DateInput />
                          </TimeField>
                        </InputGroup>
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* TO TIME */}
                <FormField
                  control={form.control}
                  name="toTime"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        To Time{" "}
                        <span className="text-destructive">*</span>
                      </FormLabel>

                      <FormControl>
                        <InputGroup className="w-full">
                          <InputAddon mode="icon">
                            <Clock3 />
                          </InputAddon>

                          <TimeField
                            value={
                              field.value
                                ? parseTime(field.value)
                                : null
                            }
                            onChange={(time) =>
                              field.onChange(
                                time
                                  ? `${String(time.hour).padStart(2, "0")}:${String(
                                      time.minute,
                                    ).padStart(2, "0")}`
                                  : "",
                              )
                            }
                          >
                            <DateInput />
                          </TimeField>
                        </InputGroup>
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* BREAK TYPE */}
                <FormField
                  control={form.control}
                  name="breakType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Break Type{" "}
                        <span className="text-destructive">*</span>
                      </FormLabel>

                      <FormControl>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select break type" />
                          </SelectTrigger>

                          <SelectContent>
                            <SelectItem value="paid">Paid</SelectItem>
                            <SelectItem value="unpaid">Unpaid</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* DURATION */}
                <FormField
                  control={form.control}
                  name="durationMinutes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Duration (Minutes)</FormLabel>

                      <FormControl>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="Enter duration in minutes"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>

                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* FLEXIBLE BREAK */}
                <FormField
                  control={form.control}
                  name="isFlexible"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center gap-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>

                      <FormLabel className="cursor-pointer">
                        Flexible Break
                      </FormLabel>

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

                {/* CUSTOM FIELDS - LAST */}
                <div className="space-y-4 border-t pt-5">
                  <div>
                    <h3 className="text-base font-semibold">
                      Custom Fields
                    </h3>

                    <p className="text-sm text-muted-foreground">
                      Additional rest/break time information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="break-time"
                    moduleField="human_resource"
                    values={customFields}
                    onChange={setCustomFields}
                    onFieldsLoaded={setCustomFieldDefinitions}
                  />
                </div>
              </DialogBody>
            </ScrollArea>

            {/* FIXED FOOTER */}
            <DialogFooter className="shrink-0 gap-2">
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
                disabled={!hasChanges || isProcessing}
              >
                {isProcessing && (
                  <LoaderCircleIcon className="animate-spin" />
                )}

                Update Rest/Break Time
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
