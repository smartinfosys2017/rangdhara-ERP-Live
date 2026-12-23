"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const formatDate = (value) => {
  if (!value) return "-";

  const d = new Date(value);

  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

const approvalVariant = (status) => {
  switch (String(status || "").toUpperCase()) {
    case "APPROVED":
      return "success";
    case "REJECTED":
      return "destructive";
    case "CLOSED":
      return "secondary";
    default:
      return "warning";
  }
};

export default function RequisitionSlipViewDialog({
  open,
  closeDialog,
  record,
}) {
  const displayUnitColumns = useMemo(() => {
    const map = new Map();

    (record?.items || []).forEach((item) => {
      (item.displayUnits || []).forEach((du) => {
        const key = String(
          du.unitId || du.unitName || du.abbreviation || ""
        );

        if (!key) return;

        if (!map.has(key)) {
          map.set(key, {
            unitId: key,
            unitName: du.unitName || du.abbreviation || "Unit",
            abbreviation: du.abbreviation || "",
          });
        }
      });
    });

    return [...map.values()];
  }, [record?.items]);

  if (!record) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && closeDialog?.()}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-1rem)] max-w-[1500px] max-h-[94vh] flex-col gap-0 overflow-hidden px-4 sm:px-6"
        variant="fullscreen"
      >
        {/* Header */}
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-3">
            <span>
              Requisition Slip: {record.requisitionNumber}
            </span>

            <Badge
              variant={approvalVariant(record.approvalStatus)}
              size="sm"
            >
              {record.approvalStatus || "PENDING"}
            </Badge>
          </DialogTitle>
        </DialogHeader>

        {/* Main Content - Vertical Scroll */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <DialogBody className="space-y-6 px-6 py-5">

            {/* Requisition Information */}
            <div className="grid gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">
                  Requisition Date
                </div>
                <div className="font-medium">
                  {formatDate(record.requisitionDate)}
                </div>
              </div>

              <div>
                <div className="text-xs text-muted-foreground">
                  Department
                </div>
                <div className="font-medium">
                  {record.departmentName || "-"}
                </div>
              </div>

              <div>
                <div className="text-xs text-muted-foreground">
                  Delivery Within Days
                </div>
                <div className="font-medium">
                  {record.deliveryWithinDays ?? 0} day(s)
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <div className="text-xs text-muted-foreground">
                  Purpose
                </div>
                <div className="font-medium">
                  {record.purpose || "-"}
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <div className="text-xs text-muted-foreground">
                  Remarks
                </div>
                <div className="whitespace-pre-wrap">
                  {record.remarks || "-"}
                </div>
              </div>

              <div>
                <div className="text-xs text-muted-foreground">
                  Created By
                </div>
                <div>{record.createdByName || "-"}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(record.createdAt)}
                </div>
              </div>

              <div>
                <div className="text-xs text-muted-foreground">
                  Updated By
                </div>
                <div>{record.updatedByName || "-"}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(record.updatedAt)}
                </div>
              </div>
            </div>

            {/* Requisition Items */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">
                Requisition Items ({record.items?.length || 0})
              </h4>

              {/* Horizontal Scroll Container */}
              <div className="w-full min-w-0 max-w-full overflow-x-auto overflow-y-hidden rounded-md border border-border bg-card shadow-xs">
                <div className="w-max min-w-full">

                  {/* Table Header */}
                  <div className="flex h-[42px] items-center gap-3 border-b bg-muted/50 px-3 text-xs font-semibold">
                    <div className="w-[40px] shrink-0">#</div>

                    <div className="w-[180px] shrink-0">
                      Item Group *
                    </div>

                    <div className="w-[210px] shrink-0">
                      Item Name *
                    </div>

                    <div className="w-[150px] shrink-0">
                      Item Condition *
                    </div>

                    <div className="w-[190px] shrink-0">
                      Brand / Manufacturer *
                    </div>

                    <div className="w-[170px] shrink-0">
                      Quantity *
                      <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        Primary
                      </span>
                    </div>

                    {displayUnitColumns.map((du) => (
                      <div
                        key={du.unitId}
                        className="w-[170px] shrink-0"
                        title={du.unitName}
                      >
                        {du.unitName}

                        <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Display
                        </span>
                      </div>
                    ))}

                    <div className="w-[200px] shrink-0">
                      Remarks
                    </div>
                  </div>

                  {/* Table Rows */}
                  {(record.items || []).map((item, idx) => {
                    const unitAbbr =
                      item.unitAbbreviation || item.unitName || "";

                    const itemDisplayMap = new Map(
                      (item.displayUnits || []).map((du) => [
                        String(
                          du.unitId ||
                          du.unitName ||
                          du.abbreviation ||
                          ""
                        ),
                        du,
                      ])
                    );

                    return (
                      <div
                        key={item.id || idx}
                        className="flex min-h-[56px] items-center gap-3 border-b px-3 py-2 text-xs last:border-b-0"
                      >
                        <div className="w-[40px] shrink-0 text-muted-foreground">
                          {idx + 1}
                        </div>

                        <div
                          className="w-[180px] shrink-0 truncate"
                          title={item.groupName || ""}
                        >
                          {item.groupName || "-"}
                        </div>

                        <div
                          className="w-[210px] shrink-0 truncate font-medium"
                          title={item.itemName || ""}
                        >
                          {item.itemName || "-"}
                        </div>

                        <div className="w-[150px] shrink-0">
                          {item.itemConditionName || "-"}
                        </div>

                        <div
                          className="w-[190px] shrink-0 truncate"
                          title={item.brandName || ""}
                        >
                          {item.brandName || "-"}
                        </div>

                        {/* Primary Quantity */}
                        <div className="w-[170px] shrink-0">
                          <div className="flex h-8 items-center rounded-md border border-input bg-muted/40 px-2.5">
                            <span className="min-w-0 flex-1 font-medium">
                              {item.qty ?? "-"}
                            </span>

                            {unitAbbr && (
                              <span className="ml-2 shrink-0 whitespace-nowrap text-muted-foreground">
                                {unitAbbr}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Display Quantities */}
                        {displayUnitColumns.map((col) => {
                          const du = itemDisplayMap.get(col.unitId);

                          const hasVal =
                            du &&
                            du.qty !== "" &&
                            du.qty !== null &&
                            du.qty !== undefined;

                          const label =
                            du?.abbreviation ||
                            du?.unitName ||
                            col.abbreviation ||
                            col.unitName;

                          return (
                            <div
                              key={col.unitId}
                              className="w-[170px] shrink-0"
                            >
                              {hasVal ? (
                                <div className="flex h-8 items-center rounded-md border border-input bg-muted/40 px-2.5">
                                  <span className="min-w-0 flex-1 font-medium">
                                    {du.qty}
                                  </span>

                                  {label && (
                                    <span className="ml-2 shrink-0 whitespace-nowrap text-muted-foreground">
                                      {label}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">
                                  -
                                </span>
                              )}
                            </div>
                          );
                        })}

                        {/* Remarks */}
                        <div className="w-[200px] shrink-0 whitespace-pre-wrap break-words">
                          {item.remarks || "-"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </DialogBody>
        </div>

        {/* Footer */}
        <DialogFooter className="shrink-0 border-t px-6 py-4">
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