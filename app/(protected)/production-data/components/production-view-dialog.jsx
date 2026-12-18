"use client";

import {
  Calendar,
  CheckCircle,
  Clock,
  Factory,
  FileText,
  Package,
  User,
  XCircle,
  Settings2,
} from "lucide-react";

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

// =======================================================
// HELPERS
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

const formatValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  return String(value);
};

const getDisplayUnitLabel = (unit) => {
  const name = unit?.unitName || "";
  const abbreviation = unit?.abbreviation || "";

  if (name && abbreviation) return `${name} (${abbreviation})`;
  return name || abbreviation || "Unit";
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

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return "-";

    return value
      .map((entry) => {
        if (entry === null || entry === undefined) return "";

        return typeof entry === "object"
          ? JSON.stringify(entry)
          : String(entry);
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

export default function ProductionViewDialog({ open, closeDialog, item }) {
  if (!item) {
    return null;
  }
  const customFields = parseCustomFields(
    item.custom_field_values || item.customFields,
  );

  const hasCustomFields = Object.keys(customFields).length > 0;
  const machineNumber = item.machine?.machineNumber || item.machineNumber;
  const itemSku = item.item?.SKU || item.itemSKU;
  const unitAbbreviation =
    item.unit?.abbreviation || item.unitAbbreviation || "";

  const quantity = formatValue(item.productionQuantity);
  const displayQuantities =
    item.displayQuantities &&
      typeof item.displayQuantities === "object" &&
      !Array.isArray(item.displayQuantities)
      ? item.displayQuantities
      : {};

  const displayUnits = Array.isArray(item.displayUnits)
    ? item.displayUnits
    : Array.isArray(item.item?.displayUnits)
      ? item.item.displayUnits
      : [];

  const availableDisplayQuantities = displayUnits
    .map((unit) => ({
      ...unit,
      quantity: displayQuantities[String(unit.id)],
    }))
    .filter(
      (unit) =>
        unit.quantity !== undefined &&
        unit.quantity !== null &&
        unit.quantity !== "",
    );
  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Production Details</DialogTitle>

          <DialogDescription>
            View complete production information.
          </DialogDescription>
        </DialogHeader>

        {/* <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7"> */}
        <DialogBody className="space-y-6">
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
            {/* PRODUCTION DATE */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Calendar className="h-4 w-4" />
                Production Date
              </div>

              <p className="text-sm">{formatDate(item.productionDate)}</p>
            </div>

            {/* SHIFT */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Clock className="h-4 w-4" />
                Shift
              </div>

              <p className="text-sm">
                {formatValue(item.shift?.name || item.shiftName)}
              </p>
            </div>

            {/* MACHINE */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Factory className="h-4 w-4" />
                Machine
              </div>

              <p className="text-sm">
                {formatValue(item.machine?.machineName || item.machineName)} - {machineNumber}
              </p>
            </div>

            {/* ITEM */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Package className="h-4 w-4" />
                Item
              </div>

              <p className="text-sm">
                {formatValue(item.item?.ItemName || item.itemName)}
              </p>

              {itemSku && (
                <p className="mt-1 text-xs text-muted-foreground">
                  SKU: {itemSku}
                </p>
              )}
            </div>

            {/* PRODUCTION QUANTITY */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Package className="h-4 w-4" />
                Quantity
              </div>

              <p className="text-sm">
                {quantity}
                {quantity !== "-" && unitAbbreviation
                  ? ` ${unitAbbreviation}`
                  : ""}
              </p>
            </div>
            {/* DISPLAY QUANTITIES */}
            <div className="rounded-lg border p-4 col-span-1 sm:col-span-2">
              <div className="mb-3 flex items-center gap-2 font-semibold">
                <Package className="h-4 w-4" />
                Display Quantities
              </div>

              {availableDisplayQuantities.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {availableDisplayQuantities.map((unit) => (
                    <div
                      key={unit.id}
                      className="rounded-md border bg-muted/30 p-3"
                    >
                      <p className="mb-1 text-xs font-medium text-muted-foreground">
                        {getDisplayUnitLabel(unit)}
                      </p>

                      <p className="text-sm font-semibold">
                        {formatValue(unit.quantity)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No display quantities available.
                </p>
              )}
            </div>
            {/* DEPARTMENT */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <User className="h-4 w-4" />
                Department
              </div>

              <p className="text-sm">
                {item.departmentNames?.length ? item.departmentNames.join(", ") : "-"}
              </p>
            </div>

            {/* STAFF */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <User className="h-4 w-4" />
                Staff
              </div>

              <p className="break-words text-sm">
                {item.staffNames?.length ? item.staffNames.join(", ") : "-"}
              </p>
            </div>

            {/* REMARKS */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <FileText className="h-4 w-4" />
                Remarks
              </div>

              <p className="whitespace-pre-wrap break-words text-sm">
                {formatValue(item.remarks)}
              </p>
            </div>

            {/* STATUS */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                {item.status ? (
                  <CheckCircle className="h-4 w-4 text-green-600" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-600" />
                )}
                Status
              </div>

              <p className="text-sm">{item.status ? "Active" : "Inactive"}</p>
            </div>

            {hasCustomFields && (
              <div className="rounded-lg border mt-3 mb-3 col-span-1 sm:col-span-2">
                <div className="flex items-center gap-2 border-b p-4 font-semibold">
                  <Settings2 className="h-4 w-4" />
                  Custom Fields
                </div>

                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                  {Object.entries(customFields).map(([key, value]) => (
                    <div key={key} className="rounded-lg border bg-muted/30 p-4">
                      <div className="mb-2 text-sm font-medium">{key}</div>

                      <div className="break-words text-sm text-muted-foreground">
                        {formatCustomFieldValue(value)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!hasCustomFields && (
              <div className="rounded-lg border p-4 col-span-1 sm:col-span-2">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Settings2 className="h-4 w-4" />
                  Custom Fields
                </div>

                <p className="text-sm text-muted-foreground">
                  No custom fields available.
                </p>
              </div>
            )}

            {/* CREATED AND UPDATED DATES */}
            <div className="grid grid-cols-1 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Created Date
                </div>

                <p className="text-sm">{formatDate(item.createdAt)}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Updated Date
                </div>

                <p className="text-sm">{formatDate(item.updatedAt)}</p>
              </div>
            </div>

            {/* CREATED BY AND UPDATED BY */}
            <div className="grid grid-cols-1 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Created By
                </div>

                <p className="break-words text-sm">
                  {formatValue(item.createdByName)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Updated By
                </div>

                <p className="break-words text-sm">
                  {formatValue(item.updatedByName)}
                </p>
              </div>
            </div>

            {/* ID */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 font-semibold">ID</div>

              <p className="break-all text-sm text-muted-foreground">
                {item.id || "-"}
              </p>
            </div>
          </div>
        </DialogBody>
        {/* </ScrollArea> */}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}