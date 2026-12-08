
"use client";

import { CalendarDays } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// =======================================================
// FORMAT DATE
// =======================================================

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

// =======================================================
// READ-ONLY FIELD
// =======================================================

function ViewField({ label, value, placeholder = "" }) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <Input
        value={value === null || value === undefined ? "" : String(value)}
        readOnly
        placeholder={placeholder}
      />
    </div>
  );
}

// =======================================================
// CUSTOM FIELDS
// =======================================================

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
    if (value === null || value === undefined || value === "") {
      return "-";
    }

    if (typeof value === "boolean") {
      return value ? "Yes" : "No";
    }

    if (Array.isArray(value)) {
      return value.join(", ");
    }

    if (typeof value === "object") {
      return JSON.stringify(value);
    }

    return String(value);
  };

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold">Custom Fields</h3>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Object.entries(customFields).map(([key, value]) => (
          <ViewField
            key={key}
            label={key}
            value={formatValue(value)}
          />
        ))}
      </div>
    </div>
  );
}

// =======================================================
// COMPONENT
// =======================================================

export default function HolidayViewDialog({
  open,
  closeDialog,
  Holiday,
}) {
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
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>View Holiday</DialogTitle>
          <DialogDescription>
            View holiday information below.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6 pt-0 px-0 min-h-0">
            <div className="space-y-5">

              {/* HOLIDAY NAME */}
              <ViewField
                label="Holiday Name"
                value={Holiday.name}
                placeholder="Holiday name"
              />

              {/* HOLIDAY DATES */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <CalendarDays className="h-4 w-4" />
                    From Date
                  </label>
                  <Input
                    value={formatDate(Holiday.fromDate)}
                    readOnly
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <CalendarDays className="h-4 w-4" />
                    To Date
                  </label>
                  <Input
                    value={formatDate(Holiday.toDate)}
                    readOnly
                  />
                </div>
              </div>

              {/* DESCRIPTION */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Description
                </label>
                <Textarea
                  value={Holiday.description || ""}
                  readOnly
                  placeholder="No description provided"
                  rows={3}
                />
              </div>

              {/* STATUS */}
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

              {/* CREATED DATE */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <CalendarDays className="h-4 w-4" />
                  Created Date
                </label>
                <Input
                  value={formatDate(Holiday.createdAt)}
                  readOnly
                />
              </div>

              {/* CREATED BY */}
              <ViewField
                label="Created By"
                value={Holiday.createdByName || "-"}
              />

              {/* UPDATED DATE */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <CalendarDays className="h-4 w-4" />
                  Updated Date
                </label>
                <Input
                  value={formatDate(Holiday.updatedAt)}
                  readOnly
                />
              </div>

              {/* UPDATED BY */}
              <ViewField
                label="Updated By"
                value={Holiday.updatedByName || "-"}
              />

              {/* ID */}
              <ViewField label="ID" value={Holiday.id} />

              {/* CUSTOM FIELDS */}
              <CustomFieldsView customFields={Holiday.customFields} />

            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
              >
                Close
              </Button>
            </DialogFooter>
          </DialogBody>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
