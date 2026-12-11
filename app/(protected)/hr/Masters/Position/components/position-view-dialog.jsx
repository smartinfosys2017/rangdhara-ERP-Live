"use client";

import {
  Building2,
  Calendar,
  CheckCircle,
  Database,
  FileText,
  Layers,
  Settings2,
  User,
  XCircle,
} from "lucide-react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

// =======================================================
// HELPERS
// =======================================================

const formatDate = (value) => {
  if (!value) {
    return "-";
  }

  return new Date(value).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatCustomFieldLabel = (key) => {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "-";
    }

    return value
      .map((item) => {
        if (item === null || item === undefined) {
          return "";
        }

        if (typeof item === "object") {
          return JSON.stringify(item);
        }

        return String(item);
      })
      .filter(Boolean)
      .join(", ");
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  return String(value);
};

// =======================================================
// COMPONENT
// =======================================================

export default function PositionViewDialog({ open, closeDialog, Position }) {
  if (!Position) {
    return null;
  }

  const customFields =
    Position.custom_field_values || Position.customFields || {};
  const hasCustomFields =
    customFields &&
    typeof customFields === "object" &&
    !Array.isArray(customFields) &&
    Object.keys(customFields).length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          closeDialog?.();
        }
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Job Position/Designation Details</DialogTitle>

          <DialogDescription>
            View complete job position/designation information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6">
            {/* JOB POSITION/DESIGNATION */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Layers className="h-4 w-4" />
                Job Position/Designation
              </div>

              <p className="text-sm">{Position.positionName || "-"}</p>
            </div>

            {/* DEPARTMENT */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Building2 className="h-4 w-4" />
                Department
              </div>

              <p className="text-sm">
                {Position.department?.name || Position.departmentName || "-"}
              </p>
            </div>

            {/* DESCRIPTION */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <FileText className="h-4 w-4" />
                Description
              </div>

              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {Position.description || "-"}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* STATUS */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  {Position.status ? (
                    <CheckCircle className="h-4 w-4 text-green-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" />
                  )}
                  Status
                </div>

                <p className="text-sm">
                  {Position.status ? "Active" : "Inactive"}
                </p>
              </div>

              {/* DEFAULT */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <CheckCircle className="h-4 w-4" />
                  Default
                </div>

                <p className="text-sm">{Position.isDefault ? "Yes" : "No"}</p>
              </div>
            </div>

            {/* CUSTOM FIELDS */}
            {hasCustomFields ? (
              <div className="rounded-lg border mt-3 mb-3">
                <div className="flex items-center gap-2 border-b p-4 font-semibold">
                  <Settings2 className="h-4 w-4" />
                  Custom Fields
                </div>

                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                  {Object.entries(customFields).map(([key, value]) => (
                    <div
                      key={key}
                      className="rounded-lg border bg-muted/30 p-4"
                    >
                      <div className="mb-2 text-sm font-medium">
                        {formatCustomFieldLabel(key)}
                      </div>

                      <div className="break-words text-sm text-muted-foreground">
                        {formatCustomFieldValue(value)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Settings2 className="h-4 w-4" />
                  Custom Fields
                </div>

                <p className="text-sm text-muted-foreground">
                  No custom fields available.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* CREATED DATE */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Created Date
                </div>

                <p className="text-sm">{formatDate(Position.createdAt)}</p>
              </div>

              {/* UPDATED DATE */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Updated Date
                </div>

                <p className="text-sm">{formatDate(Position.updatedAt)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* CREATED BY */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Created By
                </div>

                <p className="text-sm">
                  {Position.createdByName || Position.createdBy?.name || "-"}
                </p>
              </div>

              {/* UPDATED BY */}
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Updated By
                </div>

                <p className="text-sm">
                  {Position.updatedByName || Position.updatedBy?.name || "-"}
                </p>
              </div>
            </div>

            {/* SYNC INFO */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Database className="h-4 w-4" />
                Last Sync
              </div>

              <p className="text-sm">{formatDate(Position.lastSyncAt)}</p>
            </div>

            {/* ID */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 font-semibold">ID</div>

              <p className="break-all text-sm text-muted-foreground">
                {Position.id || "-"}
              </p>
            </div>
          </DialogBody>
        </ScrollArea>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
