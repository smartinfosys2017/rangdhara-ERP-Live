"use client";

import { CalendarDays } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const formatDate = (value) => {
  if (!value) return "-";

  const dateString = String(value).slice(0, 10);
  const parts = dateString.split("-");

  if (parts.length === 3) {
    const date = new Date(`${dateString}T00:00:00`);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    }
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

function ViewField({ label, value, placeholder = "", className = "" }) {
  return (
    <div className={`space-y-2 ${className}`}>
      <label className="text-sm font-medium">{label}</label>
      <Input
        value={value === null || value === undefined ? "" : String(value)}
        readOnly
        placeholder={placeholder}
      />
    </div>
  );
}

function CustomFieldsView({ customFields }) {
  if (
    !customFields ||
    typeof customFields !== "object" ||
    Array.isArray(customFields) ||
    Object.keys(customFields).length === 0
  ) {
    return null;
  }

  const formatValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  };

  return (
    <div className="col-span-1 space-y-4 border-t pt-5 sm:col-span-2">
      <h3 className="text-sm font-semibold">Custom Fields</h3>

      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        {Object.entries(customFields).map(([key, value]) => (
          <ViewField
            key={key}
            label={formatCustomFieldLabel(key)}
            value={formatValue(value)}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Read-only Holiday detail modal matching the 2-column scrollable layout.
 */
export default function HolidayViewDialog({ open, closeDialog, Holiday }) {
  if (!Holiday) return null;

  const status =
    Holiday.status === true ||
    Holiday.status === "true" ||
    Holiday.status === 1
      ? "true"
      : "false";

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) closeDialog?.();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>View Holiday</DialogTitle>
          <DialogDescription>View holiday information below.</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
            {/* Holiday Name */}
            <ViewField
              label="Holiday Name"
              value={Holiday.name}
              placeholder="Holiday name"
            />

            {/* Status */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Status</label>
              <Select value={status} disabled>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Active</SelectItem>
                  <SelectItem value="false">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* From Date */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <CalendarDays className="h-4 w-4" />
                From Date
              </label>
              <Input value={formatDate(Holiday.fromDate)} readOnly />
            </div>

            {/* To Date */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <CalendarDays className="h-4 w-4" />
                To Date
              </label>
              <Input value={formatDate(Holiday.toDate)} readOnly />
            </div>

            {/* Description */}
            <div className="col-span-1 space-y-2 sm:col-span-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={Holiday.description || ""}
                readOnly
                placeholder="No description provided"
                rows={3}
              />
            </div>

            {/* Audit Info */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <CalendarDays className="h-4 w-4" />
                Created Date
              </label>
              <Input value={formatDate(Holiday.createdAt)} readOnly />
            </div>

            <ViewField
              label="Created By"
              value={Holiday.createdByName || "-"}
            />

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <CalendarDays className="h-4 w-4" />
                Updated Date
              </label>
              <Input value={formatDate(Holiday.updatedAt)} readOnly />
            </div>

            <ViewField
              label="Updated By"
              value={Holiday.updatedByName || "-"}
            />

            {/* ID */}
            <ViewField
              label="ID"
              value={Holiday.id}
              className="col-span-1 sm:col-span-2"
            />

            {/* Custom Fields */}
            <CustomFieldsView customFields={Holiday.customFields} />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
