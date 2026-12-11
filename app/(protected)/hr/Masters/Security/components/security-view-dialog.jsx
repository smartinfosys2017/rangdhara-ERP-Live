"use client";

import { Calendar, CheckCircle, FileText, Layers, User, XCircle } from "lucide-react";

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
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDateTime } from "@/lib/helpers";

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
    return value.length ? value.join(", ") : "-";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
};

// =======================================================
// COMPONENT
// =======================================================

export default function SecurityViewDialog({
  open,

  closeDialog,

  Security,
}) {
  if (!Security) {
    return null;
  }

  const customFields = parseCustomFields(Security.customFields);
  const customFieldEntries = Object.entries(customFields);

  return (
    <Dialog
      open={open}

      onOpenChange={(value) => {
        if (!value) {
          closeDialog?.();
        }
      }}
    >
      <DialogContent>
        <div className="flex flex-col h-full max-h-[90vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle>
              Employment Bond/Security Deposit Details
            </DialogTitle>

            <DialogDescription>
              View complete employment bond/security deposit information.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
            <DialogBody className="pt-2.5 space-y-6 ">
              {/* Employment Bond/Security Deposit */}

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Layers className="h-4 w-4" />
                  Employment Bond/Security Deposit
                </div>

                <p className="text-sm">{Security.securityName || "-"}</p>
              </div>

              {/* DESCRIPTION */}

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <FileText className="h-4 w-4" />
                  Description
                </div>

                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {Security.description || "-"}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* STATUS */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    {Security.status ? (
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-600" />
                    )}
                    Status
                  </div>

                  <p className="text-sm">
                    {Security.status ? "Active" : "Inactive"}
                  </p>
                </div>

                {/* DEFAULT */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    <CheckCircle className="h-4 w-4" />
                    Default
                  </div>

                  <p className="text-sm">{Security.isDefault ? "Yes" : "No"}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* CREATED DATE */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    <Calendar className="h-4 w-4" />
                    Created Date
                  </div>

                  <p className="text-sm">
                    {Security.createdAt
                      ? formatDateTime(new Date(Security.createdAt))
                      : "-"}
                  </p>
                </div>

                {/* CREATED BY */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    <User className="h-4 w-4" />
                    Created By
                  </div>

                  <p className="text-sm">
                    {Security.createdByName || Security.createdBy?.name || "-"}
                  </p>
                </div>

                {/* UPDATED DATE */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    <Calendar className="h-4 w-4" />
                    Updated Date
                  </div>

                  <p className="text-sm">
                    {Security.updatedAt
                      ? formatDateTime(new Date(Security.updatedAt))
                      : "-"}
                  </p>
                </div>

                {/* UPDATED BY */}

                <div className="rounded-lg border p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    <User className="h-4 w-4" />
                    Updated By
                  </div>

                  <p className="text-sm">
                    {Security.updatedByName || Security.updatedBy?.name || "-"}
                  </p>
                </div>
              </div>

              {/* ID */}

              <div className="rounded-lg border p-4">
                <div className="mb-2 font-semibold">ID</div>

                <p className="break-all text-sm text-muted-foreground">
                  {Security.id || "-"}
                </p>
              </div>

              {/* CUSTOM FIELDS */}

              {customFieldEntries.length > 0 && (
                <>
                  <div className="w-full border-t border-border" />

                  <div className="w-full">
                    <h3 className="mb-4 text-sm font-semibold">
                      Custom Fields
                    </h3>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {customFieldEntries.map(([key, value]) => (
                        <div key={key} className="rounded-lg border p-4">
                          <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {formatCustomFieldLabel(key)}
                          </div>

                          <p className="break-words text-sm font-medium">
                            {formatCustomFieldValue(value)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </DialogBody>
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} >
              Close
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
