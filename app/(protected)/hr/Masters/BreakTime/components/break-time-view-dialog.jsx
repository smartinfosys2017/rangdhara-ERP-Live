"use client";

import { Calendar, Clock } from "lucide-react";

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
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";

// =======================================================
// FORMAT DATE
// =======================================================

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// =======================================================
// FORMAT TIME
// =======================================================

const formatTime = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  const timeString = String(value);
  const match = timeString.match(/(\d{2}):(\d{2})/);

  if (!match) return timeString;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) return timeString;

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

// =======================================================
// CUSTOM FIELDS HELPERS
// =======================================================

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

  return typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
};

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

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

export default function BreakTimeViewDialog({
  open,
  closeDialog,
  BreakTime,
}) {
  if (!BreakTime) return null;

  const isActive =
    BreakTime.status === true ||
    BreakTime.status === "true" ||
    BreakTime.status === 1;

  const breakType = String(BreakTime.breakType || "").toLowerCase();
  const customFields = parseCustomFields(BreakTime.customFields);
  const customFieldEntries = Object.entries(customFields);

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) closeDialog?.();
      }}
    >
      <DialogContent
        variant="fullscreen"
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>View Rest/Break Time</DialogTitle>

          <DialogDescription>
            View rest/break time information below.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6 pt-0 px-0 min-h-0">
            <div className="space-y-4">
              {/* REST/BREAK TIME NAME */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Rest/Break Time Name
                </label>

                <Input
                  value={BreakTime.name ?? ""}
                  readOnly
                  placeholder="Rest/Break time name"
                />
              </div>

              {/* FROM TIME */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Clock className="h-4 w-4" />
                  From Time
                </label>

                <Input value={formatTime(BreakTime.fromTime)} readOnly />
              </div>

              {/* TO TIME */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Clock className="h-4 w-4" />
                  To Time
                </label>

                <Input value={formatTime(BreakTime.toTime)} readOnly />
              </div>

              {/* BREAK TYPE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Break Type
                </label>

                <Input
                  value={
                    breakType
                      ? breakType.charAt(0).toUpperCase() + breakType.slice(1)
                      : "-"
                  }
                  readOnly
                />
              </div>

              {/* DURATION */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Duration (Minutes)
                </label>

                <Input
                  value={
                    BreakTime.durationMinutes !== null &&
                      BreakTime.durationMinutes !== undefined
                      ? String(BreakTime.durationMinutes)
                      : "-"
                  }
                  readOnly
                />
              </div>

              {/* FLEXIBLE BREAK */}
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={Boolean(BreakTime.isFlexible)}
                  disabled
                />

                <label className="text-sm font-medium">
                  Flexible Break
                </label>

                <span className="text-sm text-muted-foreground">
                  {BreakTime.isFlexible ? "Yes" : "No"}
                </span>
              </div>

              {/* STATUS */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Status
                </label>

                <Input
                  value={isActive ? "Active" : "Inactive"}
                  readOnly
                />
              </div>

              {/* CREATED DATE */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Calendar className="h-4 w-4" />
                  Created Date
                </label>

                <Input
                  value={formatDate(BreakTime.createdAt)}
                  readOnly
                />
              </div>

              {/* CREATED BY */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Created By
                </label>

                <Input
                  value={BreakTime.createdByName || "-"}
                  readOnly
                />
              </div>

              {/* UPDATED DATE */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Calendar className="h-4 w-4" />
                  Updated Date
                </label>

                <Input
                  value={formatDate(BreakTime.updatedAt)}
                  readOnly
                />
              </div>

              {/* UPDATED BY */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Updated By
                </label>

                <Input
                  value={BreakTime.updatedByName || "-"}
                  readOnly
                />
              </div>

              {/* ID */}
              <div className="space-y-2">
                <label className="text-sm font-medium">ID</label>

                <Input value={String(BreakTime.id ?? "")} readOnly />
              </div>

              {/* CUSTOM FIELDS */}
              {customFieldEntries.length > 0 && (
                <div className="space-y-4 border-t pt-4">
                  <h3 className="text-sm font-semibold">Custom Fields</h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {customFieldEntries.map(([key, value]) => (
                      <div key={key} className="space-y-2">
                        <label className="text-sm font-medium">
                          {formatCustomFieldLabel(key)}
                        </label>
                        <Input
                          value={formatCustomFieldValue(value)}
                          readOnly
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </DialogBody>
        </ScrollArea>

        <DialogFooter className="shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={closeDialog}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
