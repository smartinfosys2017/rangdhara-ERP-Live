"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  BookmarkPlus,
  Columns3,
  Filter,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";

// ======================================================
// TOAST HELPERS
// ======================================================

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

const showErrorToast = (message) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

// ======================================================
// HELPERS
// ======================================================

const formatDateRangeText = (from, to) => {
  if (from && to) return `${from} to ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return "";
};

const formatRangeText = (min, max) => {
  if (min !== "" && min != null && max !== "" && max != null) {
    return `${min} - ${max}`;
  }

  if (min !== "" && min != null) {
    return `Minimum ${min}`;
  }

  if (max !== "" && max != null) {
    return `Maximum ${max}`;
  }

  return "";
};

const getSelectedCount = (value) =>
  Array.isArray(value) ? value.length : 0;

// ======================================================
// REPORT TEMPLATE DIALOG
// ======================================================

export default function ReportTemplateDialog({
  open,
  onOpenChange,
  moduleName = "Item Group",
  filterOptions = {},
  columns = [],
  columnLabels = {},
  sortBy = [],
  activeTemplate = null,
  userLabels = {},
  onSaved,
}) {
  const canUpdateExisting = Boolean(
    activeTemplate?.id && activeTemplate?.isOwner,
  );

  const [saveMode, setSaveMode] = useState("new");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [nameError, setNameError] = useState("");
  const [saving, setSaving] = useState(false);

  // ======================================================
  // RESET FORM WHEN OPENED
  // ======================================================

  useEffect(() => {
    if (!open) return;

    setSaveMode("new");
    setName("");
    setDescription("");
    setIsPublic(false);
    setIsDefault(false);
    setNameError("");
  }, [open]);

  // ======================================================
  // SAVE MODE
  // ======================================================

  const handleModeChange = (mode) => {
    setSaveMode(mode);
    setNameError("");

    if (mode === "update" && canUpdateExisting) {
      setName(activeTemplate.name || "");
      setDescription(activeTemplate.description || "");
      setIsPublic(Boolean(activeTemplate.isPublic));
      setIsDefault(Boolean(activeTemplate.isDefault));
    } else {
      setName("");
      setDescription("");
      setIsPublic(false);
      setIsDefault(false);
    }
  };

  // ======================================================
  // ACTIVE FILTER BADGES
  // ======================================================

  const activeFilterBadges = useMemo(() => {
    const badges = [];

    const filters = filterOptions || {};

    const search = String(
      filters.search ?? filters.query ?? "",
    ).trim();

    if (search) {
      badges.push(`Search: "${search}"`);
    }

    // Quantity range
    const quantityRange = formatRangeText(
      filters.quantityMin,
      filters.quantityMax,
    );

    if (quantityRange) {
      badges.push(`Quantity: ${quantityRange}`);
    }

    // Price range
    const priceRange = formatRangeText(
      filters.priceMin,
      filters.priceMax,
    );

    if (priceRange) {
      badges.push(`Price: ${priceRange}`);
    }

    // Issue date
    const issueRange = formatDateRangeText(
      filters.issueFrom,
      filters.issueTo,
    );

    if (issueRange) {
      badges.push(`Issue Date: ${issueRange}`);
    }

    // Added date
    const createdRange = formatDateRangeText(
      filters.createdFrom,
      filters.createdTo,
    );

    if (createdRange) {
      badges.push(`Created Date: ${createdRange}`);
    }

    // Updated date
    const updatedRange = formatDateRangeText(
      filters.updatedFrom,
      filters.updatedTo,
    );

    if (updatedRange) {
      badges.push(`Updated Date: ${updatedRange}`);
    }

    // Created by
    if (filters.createdBy) {
      badges.push(
        `Created By: ${
          userLabels[filters.createdBy] || filters.createdBy
        }`,
      );
    }

    // Updated by
    if (filters.updatedBy) {
      badges.push(
        `Updated By: ${
          userLabels[filters.updatedBy] || filters.updatedBy
        }`,
      );
    }

    // Issue By
    const issueByCount = getSelectedCount(filters.issueById);

    if (issueByCount) {
      badges.push(`Issue By: ${issueByCount} selected`);
    }

    // Received By
    const receivedByCount = getSelectedCount(
      filters.receivedById,
    );

    if (receivedByCount) {
      badges.push(`Received By: ${receivedByCount} selected`);
    }

    // Transaction Type
    const transactionTypeCount = getSelectedCount(
      filters.transactionTypeId,
    );

    if (transactionTypeCount) {
      badges.push(
        `Transaction Type: ${transactionTypeCount} selected`,
      );
    }

    // Group
    const groupCount = getSelectedCount(filters.groupId);

    if (groupCount) {
      badges.push(`Group: ${groupCount} selected`);
    }

    // Item Type
    const itemTypeCount = getSelectedCount(filters.itemTypeId);

    if (itemTypeCount) {
      badges.push(`Item Type: ${itemTypeCount} selected`);
    }

    // Item Name
    const itemCount = getSelectedCount(filters.itemId);

    if (itemCount) {
      badges.push(`Item Name: ${itemCount} selected`);
    }

    // Backward compatibility for modules using status filters
    const status = String(filters.status ?? "all").toLowerCase();

    if (status && status !== "all") {
      badges.push(
        `Status: ${status === "active" ? "Active" : "Inactive"}`,
      );
    }

    return badges;
  }, [filterOptions, userLabels]);

  // ======================================================
  // SORT SUMMARY
  // ======================================================

  const sortSummary = useMemo(() => {
    if (!Array.isArray(sortBy) || sortBy.length === 0) {
      return "Default order";
    }

    return sortBy
      .map((item) => {
        const label = columnLabels[item.id] || item.id;

        return `${label} (${item.desc ? "Desc" : "Asc"})`;
      })
      .join(", ");
  }, [sortBy, columnLabels]);

  // ======================================================
  // SAVE TEMPLATE
  // ======================================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (saving) return;

    const trimmedName = name.trim();

    if (!trimmedName) {
      setNameError("Report template name is required.");
      return;
    }

    if (trimmedName.length > 255) {
      setNameError(
        "Report template name must not exceed 255 characters.",
      );
      return;
    }

    const isUpdating =
      saveMode === "update" && canUpdateExisting;

    const normalizedFilters = filterOptions || {};

    const searchValue = String(
      normalizedFilters.search ??
        normalizedFilters.query ??
        "",
    ).trim();

    // Preserve ALL module-specific filters.
    // This is important for Issue Receipt filters.
    const payload = {
      ...(isUpdating ? { id: activeTemplate.id } : {}),

      name: trimmedName,
      description: description.trim() || null,
      moduleName,

      filterOptions: {
        ...normalizedFilters,

        search: searchValue,
        query: searchValue,
      },

      columns: Array.isArray(columns) ? columns : [],

      sortBy: Array.isArray(sortBy)
        ? sortBy.map((item) => ({
            id: item.id,
            desc: Boolean(item.desc),
          }))
        : [],

      isPublic,
      isDefault,
      status: true,
    };

    try {
      setSaving(true);

      const response = await fetch("/api/inventory/report", {
        method: isUpdating ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to save report template.",
        );
      }

      showSuccessToast(
        result.message ||
          (isUpdating
            ? "Report template updated successfully."
            : "Report template saved successfully."),
      );

      onSaved?.(result.data);
      onOpenChange?.(false);
    } catch (error) {
      console.error("SAVE REPORT TEMPLATE ERROR:", error);

      showErrorToast(
        error?.message || "Failed to save report template.",
      );
    } finally {
      setSaving(false);
    }
  };

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (saving) return;

        onOpenChange?.(nextOpen);
      }}
    >
      <DialogContent className="w-[95vw] max-w-[540px] max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0">
        <form
          onSubmit={handleSubmit}
          className="flex h-full max-h-[90vh] flex-col overflow-hidden"
        >
          {/* HEADER */}
          <DialogHeader className="mb-0 shrink-0 border-b border-border px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-primary/10 text-primary">
                <BookmarkPlus className="size-4.5" />
              </div>

              <div className="min-w-0 text-left">
                <DialogTitle className="text-base">
                  {saveMode === "update" && canUpdateExisting
                    ? "Update Report Template"
                    : "Save as Report Template"}
                </DialogTitle>

                <DialogDescription className="mt-0.5 text-xs">
                  Save your current {moduleName.toLowerCase()} filters,
                  visible columns, and sorting for quick reuse.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* BODY */}
          <ScrollArea className="min-h-0 grow overflow-y-auto">
            <DialogBody className="space-y-5 px-6 py-5">
              {/* SAVE MODE */}
              {canUpdateExisting && (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => handleModeChange("new")}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      saveMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Save as New Template
                  </button>

                  <button
                    type="button"
                    onClick={() => handleModeChange("update")}
                    className={`truncate rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      saveMode === "update"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title={`Update "${activeTemplate.name}"`}
                  >
                    Update &ldquo;{activeTemplate.name}&rdquo;
                  </button>
                </div>
              )}

              {/* TEMPLATE NAME */}
              <div className="space-y-2">
                <Label htmlFor="report-template-name">
                  Template Name{" "}
                  <span className="text-destructive">*</span>
                </Label>

                <Input
                  id="report-template-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);

                    if (nameError) {
                      setNameError("");
                    }
                  }}
                  placeholder="e.g., Stock Movement This Month"
                  maxLength={255}
                  disabled={saving}
                  autoFocus
                />

                {nameError && (
                  <p className="text-xs text-destructive">
                    {nameError}
                  </p>
                )}
              </div>

              {/* DESCRIPTION */}
              <div className="space-y-2">
                <Label htmlFor="report-template-description">
                  Description
                </Label>

                <Textarea
                  id="report-template-description"
                  rows={2}
                  value={description}
                  onChange={(event) =>
                    setDescription(event.target.value)
                  }
                  placeholder="Optional notes about what this report template shows..."
                  disabled={saving}
                />
              </div>

              {/* CONFIGURATION PREVIEW */}
              <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">
                    Included Report Settings
                  </span>

                  <Badge variant="secondary" size="sm">
                    {moduleName}
                  </Badge>
                </div>

                {/* FILTER OPTIONS */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Filter className="size-3.5" />
                    <span>Filter Options</span>
                  </div>

                  {activeFilterBadges.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {activeFilterBadges.map((label) => (
                        <Badge
                          key={label}
                          variant="outline"
                          size="sm"
                          className="bg-background font-normal"
                        >
                          {label}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      All records (no active filters applied)
                    </p>
                  )}
                </div>

                {/* VISIBLE COLUMNS */}
                <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Columns3 className="size-3.5" />
                    <span>
                      Visible Columns (
                      {Array.isArray(columns) ? columns.length : 0})
                    </span>
                  </div>

                  {Array.isArray(columns) && columns.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {columns.map((colId) => (
                        <Badge
                          key={colId}
                          variant="secondary"
                          size="sm"
                          className="font-normal"
                        >
                          {columnLabels[colId] || colId}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Default table columns
                    </p>
                  )}
                </div>

                {/* SORT ORDER */}
                <div className="space-y-1 border-t border-border/60 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <ArrowUpDown className="size-3.5" />
                    <span>Sorting</span>
                  </div>

                  <p className="text-xs text-foreground">
                    {sortSummary}
                  </p>
                </div>
              </div>
            </DialogBody>
          </ScrollArea>

          {/* FOOTER */}
          <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-3.5 pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              disabled={saving}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={saving || !name.trim()}
            >
              <Save className="size-4" />

              {saving
                ? "Saving..."
                : saveMode === "update" && canUpdateExisting
                  ? "Update Template"
                  : "Save Template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}