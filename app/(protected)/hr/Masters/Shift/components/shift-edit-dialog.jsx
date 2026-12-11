"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { LoaderCircleIcon } from "lucide-react";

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

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { Input, InputAddon, InputGroup } from '@/components/ui/input';
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseTime } from "@internationalized/date";
import { Clock3 } from "lucide-react";
import {
  ShiftAddSchema,
  computeCrossesMidnight,
} from "../forms/shift-add-schema";
import { DateInput, TimeField } from '@/components/ui/datefield';
import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";
const DEFAULT_FORM = {
  name: "",
  inTime: "",
  outTime: "",
  graceTime: "0",
  earlyInMinutes: "0",
  lateOutMinutes: "0",
  halfDayMinutes: "240",
  fullDayMinutes: "480",
  crossesMidnight: "false",
  description: "",
  status: "true",
  isDefault: "false",
};

export default function ShiftEditDialog({
  open,
  closeDialog,
  onSuccess,
  Shift,
}) {
  const queryClient = useQueryClient();
  // =======================================================
  // CUSTOM FIELDS
  // =======================================================

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  const form = useForm({
    resolver: zodResolver(ShiftAddSchema),
    defaultValues: DEFAULT_FORM,
    mode: "onSubmit",
  });

  const inTime = form.watch("inTime");
  const outTime = form.watch("outTime");

  useEffect(() => {
    const nextValue = computeCrossesMidnight(inTime, outTime);
    if (form.getValues("crossesMidnight") !== nextValue) {
      form.setValue("crossesMidnight", nextValue, {
        shouldValidate: true,
      });
    }
  }, [inTime, outTime, form]);

  // Load existing shift data
  useEffect(() => {
    if (!open) return;

    const nextInTime = String(Shift?.inTime ?? "").slice(0, 5);
    const nextOutTime = String(Shift?.outTime ?? "").slice(0, 5);

    form.reset({
      name: Shift?.name ?? "",
      inTime: nextInTime,
      outTime: nextOutTime,
      graceTime: String(Shift?.graceTime ?? 0),
      earlyInMinutes: String(Shift?.earlyInMinutes ?? 0),
      lateOutMinutes: String(Shift?.lateOutMinutes ?? 0),
      halfDayMinutes: String(Shift?.halfDayMinutes ?? 240),
      fullDayMinutes: String(Shift?.fullDayMinutes ?? 480),
      crossesMidnight: computeCrossesMidnight(nextInTime, nextOutTime),
      description: Shift?.description ?? "",
      status:
        Shift?.status === false || Shift?.status === "false"
          ? "false"
          : "true",
      isDefault:
        Shift?.isDefault === true || Shift?.isDefault === "true"
          ? "true"
          : "false",
    });

    setCustomFields(Shift?.customFields ?? {});
    setCustomFieldDefinitions([]);
    setCustomFieldsReady(false);
  }, [open, Shift, form]);

  // Update shift
  const mutation = useMutation({
    mutationFn: async (values) => {
      if (!Shift?.id) {
        throw new Error("Shift ID is missing.");
      }

      const shiftData = {
        id: Shift.id,
        name: values.name.trim(),
        inTime: values.inTime,
        outTime: values.outTime,
        graceTime: Number(values.graceTime),
        earlyInMinutes: Number(values.earlyInMinutes),
        lateOutMinutes: Number(values.lateOutMinutes),
        halfDayMinutes: Number(values.halfDayMinutes),
        fullDayMinutes: Number(values.fullDayMinutes),
        crossesMidnight:
          computeCrossesMidnight(values.inTime, values.outTime) === "true",
        description: (values.description ?? "").trim(),
        status: values.status === "true",
        isDefault: values.isDefault === "true",
        customFields: customFields ?? {},
      };

      const response = await apiFetch("/api/hr/Shift", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shiftData),
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to update shift.");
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
              Shift updated successfully.
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" }
      );

      closeDialog?.();

      if (typeof onSuccess === "function") {
        await onSuccess(result.data);
      }

      await queryClient.invalidateQueries({
        queryKey: ["shift-shifts"],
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
              {error.message || "Unable to update shift."}
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" }
      );
    },
  });

  const isProcessing = mutation.isPending;

  const handleSave = (values) => {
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

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent>
        <form className="flex flex-col h-full max-h-[90vh]" onSubmit={form.handleSubmit(handleSave)}>
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Edit Shift
            </DialogTitle>

            <DialogDescription>
              Update shift timings and attendance settings.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">

              <DialogBody className="space-y-6 min-h-0 flex-1 py-0 mb-5 pe-3">
                {/* Shift name */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Shift Name <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter shift name"
                          maxLength={255}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* IN TIME */}
                  <FormField
                    control={form.control}
                    name="inTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          In Time <span className="text-destructive">*</span>
                        </FormLabel>

                        <FormControl>
                          <InputGroup className="w-full">
                            <InputAddon mode="icon">
                              <Clock3 />
                            </InputAddon>

                            <TimeField
                              value={field.value ? parseTime(field.value) : null}
                              onChange={(time) => {
                                const nextInTime = time
                                  ? `${String(time.hour).padStart(2, "0")}:${String(
                                    time.minute
                                  ).padStart(2, "0")}`
                                  : "";
                                field.onChange(nextInTime);
                                form.setValue(
                                  "crossesMidnight",
                                  computeCrossesMidnight(
                                    nextInTime,
                                    form.getValues("outTime")
                                  ),
                                  { shouldValidate: true }
                                );
                              }}
                            >
                              <DateInput />
                            </TimeField>
                          </InputGroup>
                        </FormControl>

                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* OUT TIME */}
                  <FormField
                    control={form.control}
                    name="outTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Out Time <span className="text-destructive">*</span>
                        </FormLabel>

                        <FormControl>
                          <InputGroup className="w-full">
                            <InputAddon mode="icon">
                              <Clock3 />
                            </InputAddon>

                            <TimeField
                              value={field.value ? parseTime(field.value) : null}
                              onChange={(time) => {
                                const nextOutTime = time
                                  ? `${String(time.hour).padStart(2, "0")}:${String(
                                    time.minute
                                  ).padStart(2, "0")}`
                                  : "";
                                field.onChange(nextOutTime);
                                form.setValue(
                                  "crossesMidnight",
                                  computeCrossesMidnight(
                                    form.getValues("inTime"),
                                    nextOutTime
                                  ),
                                  { shouldValidate: true }
                                );
                              }}
                            >
                              <DateInput />
                            </TimeField>
                          </InputGroup>
                        </FormControl>

                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Overnight shift */}
                <FormField
                  control={form.control}
                  name="crossesMidnight"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Shift Crosses Midnight?</FormLabel>
                      <FormControl>
                        <Select value={field.value} disabled>
                          <SelectTrigger>
                            <SelectValue placeholder="Select option" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="false">No</SelectItem>
                            <SelectItem value="true">Yes</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Grace and attendance settings */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="graceTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Grace Time (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="earlyInMinutes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Early In Allowed (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="lateOutMinutes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Late Out Allowed (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="halfDayMinutes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Half Day (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="fullDayMinutes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Full Day (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Description */}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Enter shift description"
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

                {/* Default */}
                <FormField
                  control={form.control}
                  name="isDefault"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Default</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select default" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="true">Yes</SelectItem>
                            <SelectItem value="false">No</SelectItem>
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
                      Additional shift information.
                    </p>
                  </div>

                  <DepartmentCustomFields
                    moduleKey="shift"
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

              <Button type="submit" disabled={isProcessing}>
                {isProcessing && (
                  <LoaderCircleIcon className="animate-spin" />
                )}
                Update Shift
              </Button>
            </DialogFooter>
          </Form>
        </form>
      </DialogContent>
    </Dialog >
  );
}