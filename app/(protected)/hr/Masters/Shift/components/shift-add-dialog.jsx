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

export default function ShiftAddDialog({
  open,
  closeDialog,
  onSuccess,
  item = null,
}) {
  const queryClient = useQueryClient();
  // Custom fields.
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

  // Reset the form when opening or changing the selected shift.
  useEffect(() => {
    if (!open) return;

    const nextInTime = item?.inTime ?? "";
    const nextOutTime = item?.outTime ?? "";

    form.reset({
      name: item?.name ?? "",
      inTime: nextInTime,
      outTime: nextOutTime,
      graceTime: String(item?.graceTime ?? 0),
      earlyInMinutes: String(item?.earlyInMinutes ?? 0),
      lateOutMinutes: String(item?.lateOutMinutes ?? 0),
      halfDayMinutes: String(item?.halfDayMinutes ?? 240),
      fullDayMinutes: String(item?.fullDayMinutes ?? 480),
      crossesMidnight: computeCrossesMidnight(nextInTime, nextOutTime),
      description: item?.description ?? "",
      status:
        item?.status === false || item?.status === "false"
          ? "false"
          : "true",
      isDefault:
        item?.isDefault === true || item?.isDefault === "true"
          ? "true"
          : "false",
    });

    setCustomFields(item?.customFields ?? {});
  }, [open, item, form]);

  const mutation = useMutation({
    mutationFn: async (values) => {
      const shiftData = {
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
        method: item ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          item ? { ...shiftData, id: item.id } : shiftData
        ),
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message ||
          `Failed to ${item ? "update" : "create"} shift.`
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
              {item
                ? "Shift updated successfully."
                : "Shift added successfully."}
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
            <AlertTitle>{error.message}</AlertTitle>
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
        <form className="flex flex-col h-full max-h-[90vh] " onSubmit={form.handleSubmit(handleSave)}>
          <DialogHeader>
            <DialogTitle>
              {item ? "Edit Shift" : "Add Shift"}
            </DialogTitle>

            <DialogDescription>
              {item
                ? "Update shift and attendance settings."
                : "Create a shift with its attendance settings."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              <DialogBody className="space-y-6 min-h-0 flex-1 py-0 mb-5 pe-3">
                {/* SHIFT NAME */}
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
                          placeholder="e.g. Morning Shift"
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

                {/* OVERNIGHT SHIFT */}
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

                {/* GRACE / EARLY / LATE */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                            max="1440"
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
                        <FormLabel>Early In (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            max="1440"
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
                        <FormLabel>Late Out (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            max="1440"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* ATTENDANCE THRESHOLDS */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="halfDayMinutes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Half-Day Threshold (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            max="1440"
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
                        <FormLabel>Full-Day Threshold (minutes)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            max="1440"
                            step="1"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* DESCRIPTION */}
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
                            <SelectItem value="true">Active</SelectItem>
                            <SelectItem value="false">Inactive</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* DEFAULT */}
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
                      setCustomFieldsReady(true);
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
                {item ? "Update Shift" : "Add Shift"}
              </Button>
            </DialogFooter>
          </Form>
        </form>
      </DialogContent>
    </Dialog>
  );
}